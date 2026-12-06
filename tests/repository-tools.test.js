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
  for (const key of ['NODE_TEST_CONTEXT', 'MAKEFLAGS', 'MFLAGS', 'ID', 'PLUGIN', 'PLUGINS', 'DEV_HOST', 'APPIMAGE', 'APPIMAGE_EXTRACT_AND_RUN']) delete env[key];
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

test('preview 在新 home 中导入内容源和解析器后才启动 AppImage', async t => {
  const {directory, run} = await fixture(t);
  const resolver = join(directory, 'plugins/resolvers/preview.resolver');
  await mkdir(resolver, {recursive: true});
  await writeFile(join(resolver, 'plugin.js'), `
export const meta = {id:'preview.resolver',name:'预览解析器',version:'1.0.0',protocol:1,kind:'resolver',matches:['*']};
export default () => ({resolver:{resolve(){return {streams:[]};}}});
`);
  const devHost = join(directory, 'fixture-dev-host.cjs');
  // 让测试宿主记录安装顺序，并在指定时模拟宿主拒绝导入。
  await writeFile(devHost, `#!/usr/bin/env node
const {mkdirSync,appendFileSync} = require('node:fs');
const {join} = require('node:path');
const path = process.argv[2];
mkdirSync(path,{recursive:true});
console.log(JSON.stringify({ready:true}));
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const {id,action,params} = JSON.parse(line);
  const pluginId = params.code.match(/id:\\s*'([^']+)'/)[1];
  if (action !== 'import' || params.code.includes('REJECT_PREVIEW')) {
    console.log(JSON.stringify({id,ok:false,error:{message:'模拟导入拒绝'}}));
    return;
  }
  appendFileSync(join(path,'imported'),pluginId+'\\n');
  console.log(JSON.stringify({id,ok:true,value:{meta:{id:pluginId},status:'ready'}}));
});
`, {mode: 0o700});
  const app = join(directory, 'preview example.AppImage');
  // 窗口测试替身只有看到两个导入记录后，才写出成功启动标记。
  await writeFile(app, [
    '#!/bin/sh', 'set -eu',
    'test "$HOME" = "$PWD/HGhub.AppImage.home"',
    'test -z "${APPIMAGE:-}"',
    'grep -qx example.demo "$XDG_DATA_HOME/com.hghub.player/hpp/imported"',
    'grep -qx preview.resolver "$XDG_DATA_HOME/com.hghub.player/hpp/imported"',
    'printf "%s" "$PWD" > ../../preview-launched', '',
  ].join('\n'));
  const args = ['preview', `APPIMAGE=${app}`, `DEV_HOST=${devHost}`];
  succeeds(run(...args));
  const marker = join(directory, 'preview-launched');
  const first = await readFile(marker, 'utf8');
  assert.match(first, /\/\.acceptance\/preview\./);
  succeeds(run(...args));
  const second = await readFile(marker, 'utf8');
  assert.notEqual(second, first);

  const file = join(resolver, 'plugin.js');
  await writeFile(file, (await readFile(file, 'utf8')) + '\n// REJECT_PREVIEW\n');
  fails(run(...args), /preview\.resolver.*模拟导入拒绝/);
  assert.equal(await readFile(marker, 'utf8'), second);
});

test('AppImage 仅在 FUSE 挂载故障后重试一次免挂载启动', async t => {
  const {directory, run} = await fixture(t);
  const app = join(directory, 'fuse-fixture.AppImage');
  const args = ['accept', 'PLUGIN=example.demo', `APPIMAGE=${app}`];
  const attempts = join(directory, '.acceptance/appimage/HGhub.AppImage.home/attempts');
  // 模拟 AppImage 运行器。第一次拒绝挂载，第二次必须保留同一个 HOME。
  await writeFile(app, [
    '#!/bin/sh', 'set -eu',
    'printf "%s\\n" "${APPIMAGE_EXTRACT_AND_RUN:-mount}" >> "$HOME/attempts"',
    'if [ "${APPIMAGE_EXTRACT_AND_RUN:-}" = 1 ]; then exit 0; fi',
    'printf "%s\\n" "/usr/bin/fusermount3: mount failed: Operation not permitted" >&2',
    'exit 127', '',
  ].join('\n'));
  const started = run(...args);
  succeeds(started);
  assert.match(started.output, /自动改用免挂载模式/);
  assert.equal(await readFile(attempts, 'utf8'), 'mount\n1\n');

  // 相同退出码但诊断不是 FUSE 时，保留原错误并且不重试。
  await writeFile(attempts, '');
  await writeFile(app, [
    '#!/bin/sh', 'set -eu',
    'printf "%s\\n" "${APPIMAGE_EXTRACT_AND_RUN:-mount}" >> "$HOME/attempts"',
    'printf "%s\\n" "无法启动图形界面" >&2',
    'exit 127', '',
  ].join('\n'));
  fails(run(...args), /无法启动图形界面/);
  assert.equal(await readFile(attempts, 'utf8'), 'mount\n');
});
