import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

// 执行真实 Makefile，但清单和插件写入临时副本，避免测试修改工作区。
async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'hghub-repo-test-'));
  t.after(() => rm(directory, {recursive: true}));
  for (const entry of ['Makefile', 'package.json', 'tools', 'plugins', 'manifest']) {
    await cp(join(root, entry), join(directory, entry), {recursive: true});
  }
  const env = {...process.env};
  // 子进程会启动独立的 node --test，不能继承外层测试运行器标记。
  for (const key of ['NODE_TEST_CONTEXT', 'MAKEFLAGS', 'MFLAGS', 'ID', 'PLUGIN', 'PLUGINS', 'DEV_HOST', 'APPIMAGE']) delete env[key];
  const run = (...args) => {
    const result = spawnSync('make', args, {cwd: directory, env, encoding: 'utf8', timeout: 10000});
    if (result.error) throw result.error;
    return {status: result.status, output: result.stdout + result.stderr};
  };
  return {directory, run};
}

function succeeds(result) {
  assert.equal(result.status, 0, result.output);
}

function fails(result, message) {
  assert.notEqual(result.status, 0, result.output);
  assert.match(result.output, message);
}

test('Makefile 中文帮助、创建骨架和单测选择', async t => {
  const {run} = await fixture(t);
  assert.match(run('help').output, /开发与测试/);
  assert.equal(run().output, run('help').output);
  succeeds(run('new', 'ID=another.source'));
  fails(run('new', 'ID=another.source'), /插件已存在/);
  fails(run('new', 'ID=..\/outside'), /合法的插件标识/);
  succeeds(run('check', 'PLUGIN=another.source'));
  succeeds(run('test', 'PLUGIN=another.source'));
  fails(run('test', 'PLUGIN=missing.source'), /没有找到插件单元测试/);
  fails(run('host-test', 'PLUGIN=missing.source'), /没有找到插件宿主测试/);
});

test('清单只包含显式选择的插件，错误输入保留原清单', async t => {
  const {directory, run} = await fixture(t);
  const path = join(directory, 'manifest/manifest.json');
  succeeds(run('manifest', 'PLUGINS=example.demo example.demo'));
  const json = await readFile(path, 'utf8');
  const [entry] = JSON.parse(json).plugins;
  assert.equal(JSON.parse(json).plugins.length, 1);
  assert.deepEqual(entry, {
    id: 'example.demo',
    name: '虚构影视源',
    version: '1.0.0',
    url: 'https://raw.githubusercontent.com/hujingnb/HGhub-plugins/master/plugins/sources/example.demo/plugin.js',
  });
  succeeds(run('check'));
  fails(run('manifest'), /显式指定/);
  fails(run('manifest', 'PLUGINS=missing.source'), /插件不存在/);
  assert.equal(await readFile(path, 'utf8'), json);
  // 手工修改的清单条目也要被 check 检出。
  await writeFile(path, JSON.stringify({plugins: [{...entry, version: '2.0.0'}]}));
  fails(run('check'), /version 不一致/);
  await writeFile(path, JSON.stringify({plugins: [entry, entry]}));
  fails(run('check'), /不存在或重复/);
});

test('校验发现无效版本、目录身份不符和跨类型 ID 重复', async t => {
  const {directory, run} = await fixture(t);
  const plugin = join(directory, 'plugins/sources/example.demo/plugin.js');
  const original = await readFile(plugin, 'utf8');
  await writeFile(plugin, original.replace('1.0.0', '01.0.0'));
  fails(run('check'), /插件版本无效/);
  await writeFile(plugin, original.replace('example.demo', 'another.source'));
  fails(run('check'), /身份与目录不一致/);
  await writeFile(plugin, original + '\nexport const extra = true;\n');
  fails(run('check'), /只应导出/);
  await writeFile(plugin, original);
  await mkdir(join(directory, 'plugins/resolvers/example.demo'), {recursive: true});
  fails(run('check'), /插件 ID 重复/);
});

test('accept 单测失败时不准备文件，通过后使用隔离目录启动', async t => {
  const {directory, run} = await fixture(t);
  const app = join(directory, 'fixture with spaces.AppImage');
  // 测试替身仅记录自己是否收到正确的隔离环境。
  await writeFile(app, [
    '#!/bin/sh', 'set -eu',
    'test -z "${APPIMAGE:-}"',
    'test "$HOME" = "$PWD/HGhub.AppImage.home"',
    'test "$XDG_DATA_HOME" = "$HOME/data"',
    'printf launched > "$HOME/marker"', '',
  ].join('\n'));
  const path = join(directory, 'plugins/sources/example.demo/tests/plugin.test.js');
  const original = await readFile(path, 'utf8');
  await writeFile(path, "throw new Error('模拟单测失败');\n");
  fails(run('accept', 'PLUGIN=example.demo', `APPIMAGE=${app}`), /模拟单测失败/);
  const executable = join(directory, '.acceptance/appimage/HGhub.AppImage');
  await assert.rejects(readFile(executable), {code: 'ENOENT'});
  await writeFile(path, original);
  succeeds(run('appimage', `APPIMAGE=${app}`));
  await assert.rejects(readFile(`${executable}.home/marker`), {code: 'ENOENT'});
  succeeds(run('accept', 'PLUGIN=example.demo'));
  assert.equal(await readFile(`${executable}.home/marker`, 'utf8'), 'launched');
});
