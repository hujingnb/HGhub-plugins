import assert from 'node:assert/strict';
import test from 'node:test';
import create, {meta} from '../plugin.js';

const firstUrl = 'https://media.example.invalid/sample.mp4';
class PluginError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function plugin(get = () => firstUrl) {
  return create({settings: {get}, PluginError});
}

test('元信息和推荐分区', () => {
  assert.equal(meta.id, 'example.demo');
  assert.equal(meta.protocol, 1);
  const {items, next} = plugin().home.getSections({});
  assert.equal(next, null);
  assert.equal(items[0].items[0].id, 'demo');
});

test('搜索支持匹配、无结果和空输入', () => {
  const {search} = plugin().search;
  assert.equal(search({query: ' 示例 '}).items[0].id, 'demo');
  assert.deepEqual(search({query: '无匹配'}), {items: [], next: null});
  assert.throws(() => search({query: ' '}), {code: 'INVALID_ARGUMENT'});
});

test('详情、选集和刷新使用稳定 ID 与当前设置', () => {
  let url = firstUrl;
  const {media} = plugin(() => url);
  const detail = media.getDetail({id: 'demo'});
  const [playlist] = detail.playlists;
  const [episode] = playlist.episodes;
  const args = {mediaId: detail.id, playlistId: playlist.id, episodeId: episode.id};
  assert.deepEqual(media.resolvePlayback(args), {streams: [{url: firstUrl, format: 'progressive'}]});
  url = 'https://media.example.invalid/refreshed.mp4';
  assert.equal(media.resolvePlayback({...args, reason: 'refresh'}).streams[0].url, url);
  assert.throws(() => media.getDetail({id: 'missing'}), {code: 'NOT_FOUND'});
  for (const field of ['mediaId', 'playlistId', 'episodeId']) {
    assert.throws(() => media.resolvePlayback({...args, [field]: 'missing'}), {code: 'NOT_FOUND'});
  }
  for (const invalid of ['', 'http://media.example.invalid/demo.mp4', 'https://']) {
    assert.throws(() => plugin(() => invalid).media.resolvePlayback(args), {code: 'INVALID_ARGUMENT'});
  }
});
