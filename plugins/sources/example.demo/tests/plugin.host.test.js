import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {withDevHost} from '../../../../tools/dev-host.js';

test('真实 QuickJS 导入、推荐、搜索、详情和取流', async () => {
  const code = await readFile(new URL('../plugin.js', import.meta.url), 'utf8');
  const url = 'https://media.example.invalid/sample.mp4';
  await withDevHost(async request => {
    const {meta, methods} = await request('import', {code});
    assert.equal(meta.id, 'example.demo');
    const call = (method, args = {}) => request('call', {id: meta.id, method, args});
    assert(methods.includes('media.resolvePlayback'));
    assert.equal((await call('home.getSections')).items[0].items[0].id, 'demo');
    const {items} = await call('search.search', {query: '示例'});
    assert.equal(items[0].id, 'demo');
    const detail = await call('media.getDetail', {id: items[0].id});
    const [playlist] = detail.playlists;
    const args = {mediaId: detail.id, playlistId: playlist.id, episodeId: playlist.episodes[0].id, reason: 'play', codecs: ['h264']};
    await assert.rejects(call('media.resolvePlayback', args), {code: 'INVALID_ARGUMENT'});
    await request('settings.set', {id: meta.id, key: 'videoUrl', value: url});
    const {streams} = await call('media.resolvePlayback', args);
    assert.equal(streams[0].url, url);
    assert.equal(streams[0].format, 'progressive');
  });
});
