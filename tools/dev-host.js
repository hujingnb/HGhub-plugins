import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {access, mkdtemp, rm} from 'node:fs/promises';
import {constants} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

// 用逐行 JSON 与独立宿主通信。调用者可提供需要保留的预览数据目录。
export async function withDevHost(work, {dataDirectory, timeout = 45000} = {}) {
  const binary = process.env.DEV_HOST;
  assert(binary, '请设置 DEV_HOST 指定官方 dev_host');
  await access(binary, constants.X_OK).catch(error => {
    throw new Error(`无法执行官方 dev_host：${binary}。构建方法见 docs/acceptance.md`, {cause: error});
  });
  const directory = dataDirectory ?? await mkdtemp(join(tmpdir(), 'hghub-plugins-host-'));
  const child = spawn(binary, [directory], {stdio: ['pipe', 'pipe', 'inherit'], timeout, killSignal: 'SIGKILL'});
  const closed = once(child, 'close');
  // 启动或退出阶段会统一报告进程错误，提前监听防止快速退出产生未处理拒绝。
  closed.catch(() => {});
  // 子进程提前退出时由回复读取或退出状态报告，避免 EPIPE 抢占原始错误。
  child.stdin.on('error', () => {});
  const lines = createInterface({input: child.stdout});
  const iterator = lines[Symbol.asyncIterator]();
  let sequence = 0;

  async function read() {
    const {done, value} = await iterator.next();
    assert(!done, 'dev_host 在回复前退出或超时');
    return JSON.parse(value);
  }

  try {
    await once(child, 'spawn');
    assert.equal((await read()).ready, true);
    await work(async (action, params = {}) => {
      const id = ++sequence;
      child.stdin.write(JSON.stringify({id, action, params: {requestId: `test-${id}`, ...params}}) + '\n');
      const response = await read();
      assert.equal(response.id, id, 'dev_host 回复 ID 不匹配');
      if (!response.ok) {
        throw Object.assign(new Error(response.error?.message || 'dev_host 调用失败'), {code: response.error?.code});
      }
      return response.value;
    });
  } finally {
    // 关闭 stdin 通知宿主退出，等进程结束后再回收其数据目录。
    lines.close();
    child.stdin.end();
    try {
      const [code, signal] = await closed;
      assert.equal(code, 0, `dev_host 异常退出：${code ?? signal}`);
    } finally {
      // 只清理由本函数创建的临时测试目录，预览数据由客户端继续使用。
      if (!dataDirectory) await rm(directory, {recursive: true, force: true});
    }
  }
}
