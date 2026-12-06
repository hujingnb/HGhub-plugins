import assert from 'node:assert/strict';
import {mkdtemp, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {withDevHost} from '../tools/dev-host.js';

test('stdio 适配器匹配请求、传递业务错误并清理数据目录', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'hghub-dev-host-test-'));
  t.after(() => rm(directory, {recursive: true}));
  const binary = join(directory, 'dev-host-fixture');
  // 模拟官方 dev_host 的就绪与逐行回复，固定返回可判断的请求 ID。
  await writeFile(binary, `#!/usr/bin/env node
const readline = require('node:readline');
console.log(JSON.stringify({ready:true}));
readline.createInterface({input:process.stdin}).on('line', line => {
  const {id,action,params} = JSON.parse(line);
  const reply = action === 'fail'
    ? {id,ok:false,error:{code:'NOT_FOUND',message:'找不到'}}
    : {id:id + (action === 'wrong-id' ? 1 : 0),ok:true,value:{params,dir:process.argv[2]}};
  console.log(JSON.stringify(reply));
});
`, {mode: 0o700});
  const prev = process.env.DEV_HOST;
  t.after(() => {
    if (prev === undefined) delete process.env.DEV_HOST;
    else process.env.DEV_HOST = prev;
  });
  process.env.DEV_HOST = join(directory, 'missing');
  await assert.rejects(withDevHost(() => assert.fail()), /无法执行官方 dev_host/);
  process.env.DEV_HOST = binary;

  let dataDir;
  await withDevHost(async request => {
    const value = await request('call', {id: 'demo'});
    dataDir = value.dir;
    assert.deepEqual(value.params, {requestId: 'test-1', id: 'demo'});
    await assert.rejects(request('fail'), {code: 'NOT_FOUND', message: '找不到'});
    await assert.rejects(request('wrong-id'), /回复 ID 不匹配/);
  });
  await assert.rejects(readdir(dataDir), {code: 'ENOENT'});
});
