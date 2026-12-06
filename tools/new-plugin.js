import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {discover, root, validId} from './plugin-metadata.js';

// 复制虚构源为开发起点，测试里的插件 ID 与脚本一并替换。
const all = await discover();
const id = process.env.ID;
assert(typeof id === 'string' && validId.test(id), '使用 ID 指定合法的插件标识');
assert(!all.has(id), `插件已存在：${id}`);
const example = all.get('example.demo');
assert(example, '仓库缺少源开发示例');
const templates = ['plugin.js', 'tests/plugin.test.js', 'tests/plugin.host.test.js'];
const contents = await Promise.all(templates.map(file => readFile(join(example.directory, file), 'utf8')));
const directory = join(root, 'plugins', 'sources', id);
// 不使用递归创建，避免重试或并发时覆写已存在的目标。
await mkdir(directory);
await mkdir(join(directory, 'tests'));
for (const [index, file] of templates.entries()) {
  await writeFile(join(directory, file), contents[index].replaceAll('example.demo', id));
}
await writeFile(join(directory, 'README.md'), `# ${id}\n\n由虚构影视源复制的开发起点。提交实际插件前更新用途、能力、用法和复测步骤。\n`);
console.log(directory);
