import assert from 'node:assert/strict';
import {lstat, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const manifestFile = join(root, 'manifest', 'manifest.json');
const rawBase = 'https://raw.githubusercontent.com/hujingnb/HGhub-plugins/master/';
export const validId = /^[a-z0-9][a-z0-9._-]{0,63}$/;

// 两类插件共用 ID 空间。尚无独立解析器时，resolvers 目录可以不存在。
export async function discover() {
  const plugins = new Map();
  for (const kind of ['source', 'resolver']) {
    const path = join(root, 'plugins', `${kind}s`);
    const dirs = await readdir(path, {withFileTypes: true}).catch(error => {
      if (kind === 'resolver' && error.code === 'ENOENT') return [];
      throw error;
    });
    for (const entry of dirs) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const id = entry.name;
      assert.match(id, validId, `插件目录 ID 无效：${id}`);
      assert(!plugins.has(id), `插件 ID 重复：${id}`);
      const relative = `plugins/${kind}s/${id}/plugin.js`;
      plugins.set(id, {id, kind, directory: join(path, id), relative});
    }
  }
  return plugins;
}

// 静态目录约定与可导入模块的公开元信息需要一致。真实 QuickJS 契约另行验证。
export async function inspect(plugin) {
  const file = join(root, plugin.relative);
  const stat = await lstat(file);
  assert(stat.isFile() && stat.size <= 2 * 1024 * 1024, `插件文件无效或超过 2 MiB：${plugin.relative}`);
  const exports = await import(pathToFileURL(file));
  assert.deepEqual(Object.keys(exports), ['default', 'meta'], `插件只应导出 meta 和默认工厂：${plugin.id}`);
  const {meta, default: create} = exports;
  assert(meta && meta.id === plugin.id && (meta.kind ?? 'source') === plugin.kind, `插件身份与目录不一致：${plugin.id}`);
  assert(typeof meta.name === 'string' && meta.name.trim() && [...meta.name].length <= 60, `插件名称无效：${plugin.id}`);
  assert(typeof meta.version === 'string' && /^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(meta.version)
    && meta.version.split('.').every(part => Number.isSafeInteger(Number(part))), `插件版本无效：${plugin.id}`);
  assert(meta.protocol === 1 && typeof create === 'function', `插件协议或工厂无效：${plugin.id}`);
  if (plugin.kind === 'resolver') assert(Array.isArray(meta.matches) && meta.matches.length > 0, `解析器缺少 matches：${plugin.id}`);
  return meta;
}

// 从源脚本读取版本，分发时保持清单和脚本使用同一身份。
export async function manifestEntry(plugin) {
  const {id, name, version, description} = await inspect(plugin);
  return {id, name, version, ...(description ? {description} : {}), url: rawBase + plugin.relative};
}
