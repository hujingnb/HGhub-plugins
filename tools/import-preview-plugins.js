import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {withDevHost} from './dev-host.js';
import {discover, root} from './plugin-metadata.js';

try {
  const dataDirectory = process.argv[2];
  assert(dataDirectory, '请提供 AppImage 预览环境的 HPP 数据目录');
  const plugins = await discover();
  assert(plugins.size > 0, '仓库中没有可预览的插件');

  // 按源码目录预装全部插件，包含未发布的示例与独立解析器。
  // 等宿主退出并落盘后再打开客户端，两个进程不会同时写索引。
  await withDevHost(async request => {
    for (const plugin of plugins.values()) {
      try {
        const code = await readFile(join(root, plugin.relative), 'utf8');
        const {meta, error, status} = await request('import', {code});
        assert.equal(meta.id, plugin.id, '插件 ID 与目录不一致');
        if (error) {
          // 已存入索引的初始化错误留给人工查看，导入本身失败则停止启动。
          console.warn(`已导入 ${plugin.id}，初始化状态 ${status}：${error.message}`);
        } else {
          console.log(`已导入 ${plugin.id}`);
        }
      } catch (error) {
        throw new Error(`导入 ${plugin.id} 失败：${error.message}`, {cause: error});
      }
    }
  }, {dataDirectory, timeout: Math.max(45000, plugins.size * 75000)});
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
