import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {discover, inspect, manifestEntry, manifestFile} from './plugin-metadata.js';

// 清单只检查已入选条目。允许仓库有尚未发布的插件和空清单。
async function checkManifest(plugins) {
  const bytes = await readFile(manifestFile);
  assert(bytes.length <= 1024 * 1024, '订阅清单超过 1 MiB');
  const {plugins: entries} = JSON.parse(bytes);
  assert(Array.isArray(entries) && entries.length <= 500, '订阅清单须包含最多 500 条插件');
  const seen = new Set();
  for (const entry of entries) {
    assert(entry && plugins.has(entry.id) && !seen.has(entry.id), `清单插件不存在或重复：${entry?.id}`);
    const expected = await manifestEntry(plugins.get(entry.id));
    for (const key of ['name', 'version', 'url']) {
      assert.equal(entry[key], expected[key], `清单与插件的 ${key} 不一致：${entry.id}`);
    }
    seen.add(entry.id);
  }
}

const plugins = await discover();
const id = process.env.PLUGIN;
if (id) assert(plugins.has(id), `插件不存在：${id}`);
const selected = id ? [plugins.get(id)] : [...plugins.values()];
for (const plugin of selected) await inspect(plugin);
await checkManifest(plugins);
console.log(`已检查 ${selected.length} 个插件与订阅清单`);
