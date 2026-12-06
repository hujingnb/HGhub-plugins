import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {rename, rm, writeFile} from 'node:fs/promises';
import {discover, manifestEntry, manifestFile} from './plugin-metadata.js';

// 只生成明确指定的分发集合。重复 ID 按首次出现的顺序去重。
const all = await discover();
const ids = [...new Set((process.env.PLUGINS ?? '').trim().split(/\s+/).filter(Boolean))];
assert(ids.length > 0 && ids.length <= 500, '用 PLUGINS 显式指定 1–500 个待分发插件');
const plugins = await Promise.all(ids.map(id => {
  assert(all.has(id), `插件不存在：${id}`);
  return manifestEntry(all.get(id));
}));
const json = JSON.stringify({plugins}, null, 2) + '\n';
assert(Buffer.byteLength(json) <= 1024 * 1024, '订阅清单超过 1 MiB');
// 所有条目校验通过后同目录原子替换，防止生成失败破坏现有订阅。
const temporary = `${manifestFile}.${randomUUID()}.tmp`;
try {
  await writeFile(temporary, json, {flag: 'wx'});
  await rename(temporary, manifestFile);
} finally {
  await rm(temporary, {force: true});
}
console.log(manifestFile);
