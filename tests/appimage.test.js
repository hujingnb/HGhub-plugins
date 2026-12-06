import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {prepareAppImage} from '../tools/appimage.js';

const script = '#!/bin/sh\nexit 0\n';
const releaseUrl = 'https://api.github.com/repos/Minireel/HGhub/releases/latest';
const assetUrl = 'https://github.com/Minireel/HGhub/releases/download/v0.0.6/HGhub_0.0.6_amd64.AppImage';

test('优先使用指定 AppImage，后续运行复用本地文件和 home', async () => {
  const root = await mkdtemp(join(tmpdir(), 'hghub-appimage-test-'));
  try {
    const source = join(root, 'local.AppImage');
    const directory = join(root, 'acceptance');
    await writeFile(source, script);
    const noNetwork = () => assert.fail('本地已有 AppImage 时不应联网');
    const first = await prepareAppImage({directory, source, fetch: noNetwork});
    assert.equal(first.executable, join(directory, 'HGhub.AppImage'));
    assert.equal(first.env.HOME, join(directory, 'HGhub.AppImage.home'));
    assert.equal(first.env.XDG_DATA_HOME, join(first.env.HOME, 'data'));
    await writeFile(join(first.env.HOME, 'state-marker'), 'persisted');
    const second = await prepareAppImage({directory, fetch: noNetwork});
    assert.equal(await readFile(second.executable, 'utf8'), script);
    assert.equal(await readFile(join(second.env.HOME, 'state-marker'), 'utf8'), 'persisted');
  } finally {
    await rm(root, {recursive: true});
  }
});

test('没有本地 AppImage 时下载匹配架构的官方发行资产', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hghub-appimage-test-'));
  try {
    const requests = [];
    const fakeFetch = async url => {
      requests.push(String(url));
      if (String(url) === releaseUrl) {
        return Response.json({assets: [{name: 'HGhub_0.0.6_amd64.AppImage', browser_download_url: assetUrl}]});
      }
      return new Response(script);
    };
    const result = await prepareAppImage({directory, architecture: 'x64', fetch: fakeFetch});
    assert.deepEqual(requests, [releaseUrl, assetUrl]);
    assert.equal(await readFile(result.executable, 'utf8'), script);
  } finally {
    await rm(directory, {recursive: true});
  }
});

test('下载失败或摘要不符时不留下可执行文件或暂存目录', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'hghub-appimage-test-'));
  t.after(() => rm(directory, {recursive: true}));
  // 先模拟资产请求失败，再模拟完整下载但内容与官方摘要不符。
  for (const status of [502, 200]) {
    const fakeFetch = async url => String(url) === releaseUrl
      ? Response.json({assets: [{
        name: 'HGhub_0.0.6_amd64.AppImage',
        browser_download_url: assetUrl,
        digest: 'sha256:' + '0'.repeat(64),
      }]})
      : new Response(script, {status});
    await assert.rejects(
      prepareAppImage({directory, architecture: 'x64', fetch: fakeFetch}),
      status === 502 ? /HTTP 502/ : /SHA-256 与官方 Release 不一致/,
    );
    assert.deepEqual(await readdir(directory), []);
  }
});
