import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream, createWriteStream} from 'node:fs';
import {chmod, copyFile, lstat, mkdir, mkdtemp, rename, rm, stat} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';

const releaseUrl = 'https://api.github.com/repos/Minireel/HGhub/releases/latest';

// 只从官方最新 Release 选择本机架构的资产，发布方提供摘要时核对内容。
async function downloadLatest(path, architecture, fetch) {
  const suffixes = {x64: ['amd64', 'x86_64'], arm64: ['arm64', 'aarch64']}[architecture];
  assert(suffixes, `没有配置 ${architecture} 架构的 AppImage`);
  const release = await fetch(releaseUrl, {signal: AbortSignal.timeout(30000)});
  assert(release.ok, `读取 HGhub 官方 Release 失败：HTTP ${release.status}`);
  const {assets, tag_name: tag} = await release.json();
  const matches = assets.filter(asset => suffixes.some(arch => asset.name.endsWith(`_${arch}.AppImage`)));
  assert.equal(matches.length, 1, `官方最新版 ${tag ?? ''} 没有唯一匹配 ${architecture} 的 AppImage`);
  const asset = matches[0];
  const url = new URL(asset.browser_download_url);
  assert(url.origin === 'https://github.com' &&
    url.pathname.toLowerCase().startsWith('/minireel/hghub/releases/download/'), 'AppImage 链接不属于 HGhub 官方 Release');
  const response = await fetch(url.href, {signal: AbortSignal.timeout(300000)});
  assert(response.ok && response.body, `下载 ${asset.name} 失败：HTTP ${response.status}`);
  await pipeline(response.body, createWriteStream(path, {flags: 'wx'}));

  if (typeof asset.digest === 'string' && /^sha256:[a-f0-9]{64}$/i.test(asset.digest)) {
    const hash = createHash('sha256');
    for await (const bytes of createReadStream(path)) hash.update(bytes);
    assert.equal(`sha256:${hash.digest('hex')}`, asset.digest.toLowerCase(), 'AppImage SHA-256 与官方 Release 不一致');
  }
}

export async function prepareAppImage({
  directory,
  source,
  architecture = process.arch,
  fetch = globalThis.fetch,
}) {
  assert.equal(process.platform, 'linux', 'HGhub AppImage 验收需要 Linux');
  const executable = join(directory, 'HGhub.AppImage');
  const home = `${executable}.home`;
  await mkdir(directory, {recursive: true});
  const existing = await lstat(executable).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  assert(!existing || existing.isFile(), `AppImage 路径应为普通文件：${executable}`);

  // 显式指定的本地文件优先。下载或复制先写临时目录，成功后再替换。
  if ((source && resolve(source) !== resolve(executable)) || !existing) {
    const staging = await mkdtemp(join(directory, '.prepare-'));
    const pending = join(staging, 'HGhub.AppImage');
    try {
      if (source) {
        assert((await stat(source)).isFile(), `本地 AppImage 应为普通文件：${source}`);
        await copyFile(source, pending);
      } else {
        await downloadLatest(pending, architecture, fetch);
      }
      await chmod(pending, 0o700);
      await rename(pending, executable);
    } finally {
      await rm(staging, {recursive: true});
    }
  } else {
    await chmod(executable, 0o700);
  }

  // 可执行文件与同名 .home 同目录，XDG 和临时数据也进入这个便携目录。
  const env = {
    HOME: home,
    XDG_CONFIG_HOME: join(home, 'config'),
    XDG_DATA_HOME: join(home, 'data'),
    XDG_CACHE_HOME: join(home, 'cache'),
    XDG_STATE_HOME: join(home, 'state'),
    TMPDIR: join(home, 'tmp'),
  };
  for (const path of Object.values(env)) await mkdir(path, {recursive: true});
  return {executable, env};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const app = await prepareAppImage({
      directory: fileURLToPath(new URL('../.acceptance/appimage/', import.meta.url)),
      source: process.env.APPIMAGE,
    });
    console.log(`HGhub AppImage：${app.executable}\n隔离 home：${app.env.HOME}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
