export const meta = {
  id: 'example.demo',
  name: '虚构影视源',
  version: '1.0.0',
  protocol: 1,
  settings: [{key: 'videoUrl', type: 'text', label: '测试 HTTPS MP4 地址', default: ''}],
};

// 工厂只构造能力，示例作品由内存提供，不访问任何上游。
export default function create(hg) {
  const card = {id: 'demo', title: '示例影片', type: 'movie'};
  const page = items => ({items, next: null});

  return {
    home: {
      getSections() {
        return page([{id: 'featured', title: '推荐', layout: 'row', items: [card]}]);
      },
    },
    search: {
      search({query}) {
        const keyword = query.trim();
        if (!keyword) throw new hg.PluginError('INVALID_ARGUMENT', '搜索词不能为空');
        return page(card.title.includes(keyword) ? [card] : []);
      },
    },
    media: {
      getDetail({id}) {
        if (id !== card.id) throw new hg.PluginError('NOT_FOUND', '作品不存在');
        // 列表与分集 ID 与取流方法使用同一约定，序号只用于展示。
        return {...card, playlists: [{id: 'main', episodes: [{id: 'first', index: 1, label: '正片'}]}]};
      },
      resolvePlayback({mediaId, playlistId, episodeId}) {
        if (mediaId !== card.id || (playlistId !== undefined && playlistId !== 'main') || episodeId !== 'first') {
          throw new hg.PluginError('NOT_FOUND', '分集不存在');
        }
        // 每次取流都读取当前配置，刷新不会复用旧地址。
        const url = hg.settings.get('videoUrl');
        if (typeof url !== 'string' || !/^https:\/\/[^\s/]+/i.test(url)) {
          throw new hg.PluginError('INVALID_ARGUMENT', '请在插件设置中填写测试 HTTPS MP4 地址');
        }
        return {streams: [{url, format: 'progressive'}]};
      },
    },
  };
}
