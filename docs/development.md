# 开发 HGhub 插件

本仓库以 [HPP 协议](https://minireel.github.io/HGhub/docs/plugin-protocol/README.html) 为准。HPP 仍是草案，写代码前对照 [当前支持状态](https://minireel.github.io/HGhub/docs/developers/status.html) 和目标 HGhub 版本。

## 创建插件

本地工具使用 Node.js 22+ 和 GNU Make。运行 `make` 查看命令。虚构影视源位于 `plugins/sources/example.demo/`，包含插件、单测、真实宿主测试和使用说明。用 `make new ID=my.source` 复制这个示例作为新内容源的起点。独立解析器可根据下述契约建立自己的目录。

```text
plugins/sources/<id>/
├── plugin.js
├── README.md
└── tests/
    ├── plugin.test.js
    ├── plugin.host.test.js
    └── fixtures/            # 有上游响应时存脱敏样本
```

插件交付一个自包含 UTF-8 ES 模块（最大 2 MiB），导出 `meta` 和默认工厂。插件 README 说明能力、线路、登录与配置要求、使用步骤和复测样本。目录名等于 `meta.id`，更新保持 ID 稳定，版本按各插件的 `meta.version` 单独管理。

```js
export const meta = {id: 'my.source', name: '我的内容源', version: '1.0.0', protocol: 1};
export default function create(hg) {
  // 返回插件实现的能力对象。完整范例见 example.demo。
}
```

详细字段、设置和版本约束见 [插件文件协议](https://minireel.github.io/HGhub/docs/plugin-protocol/01-plugin-file.html)。模块顶层和工厂保持轻量，网络、Cookie 和存储操作放在宿主调用的方法内。

## 插件应该提供什么

先核实站点实际支持的内容和接口，再选择能力。调用签名为 `(params, ctx)`，返回结构按官方协议填写。声明一个能力组时实现该组的全部必需方法。

| 场景 | 关键能力 |
| --- | --- |
| 点播源 | `media.getDetail({id})` 返回详情和播放列表，`media.resolvePlayback({mediaId, playlistId?, episodeId, reason, ...})` 返回 `PlaybackInfo`。提供至少一个发现入口，如首页、搜索或分类。 |
| 首页、分类和搜索 | `home.getSections` 返回推荐分区，`catalog.getCategories` 和 `catalog.list` 提供分类目录，`search.search` 返回作品分页。 |
| 纯直播源 | `live.getGroups`、`live.listChannels` 和 `live.resolve`。 |
| 独立解析器 | 放在 `plugins/resolvers/<id>/`，声明 `meta.kind: 'resolver'` 和 `meta.matches`，实现 `resolver.resolve`。 |
| 账号及其他可选能力 | 登录声明 `auth.getMethods/submit/getProfile/logout`。字幕、评论、图文、进度和线路按已核实的站点能力实现。 |

完整签名和必需方法以 [能力模块](https://minireel.github.io/HGhub/docs/plugin-protocol/06-capabilities.html) 和 [内容模型](https://minireel.github.io/HGhub/docs/plugin-protocol/05-content-model.html) 为准。

## 从搜索到播放

1. 用 `hg.http.fetch({url, query, responseType: 'json', signal: ctx.signal})` 请求站点。检查状态和字段，把结果映射为作品卡片及下一页游标。游标可在运行时重载后继续使用。
2. 用作品 ID 请求详情，保留真实的播放列表和分集 ID。排序用 `index`，跨来源匹配使用明确的季集编号。
3. 播放时使用宿主传来的作品、列表和分集 ID 取流。MP4 返回 progressive，HLS 返回 hls，需要其他解析器处理的播放页返回 `kind: 'page'`。资源需要的请求头随资源返回。流地址过期时按 `reason: 'refresh'` 重新获取，并提供正确的毫秒有效期。
4. 持久状态用 `hg.storage`，用户配置用 `hg.settings`。失败用 `hg.PluginError` 表达，透传取消信号。网页登录按宿主特性开放，测试和日志不保留真实凭据。

具体用法见 [官方教程](https://minireel.github.io/HGhub/docs/developers/quickstart.html)、[宿主 API](https://minireel.github.io/HGhub/docs/plugin-protocol/04-host-api.html) 和 [媒体传输](https://minireel.github.io/HGhub/docs/plugin-protocol/09-media-transport.html)。

## 测试与分发

- `make check [PLUGIN=<id>]` 检查身份、文件、导出、版本和清单。
- `make test [PLUGIN=<id>]` 执行 Node 单元测试。测试注入假的 `hg`，独立验证所声明的每个方法及其失败分支。按能力覆盖非法输入、空结果、坏数据、分页、上游失败、取消、取流刷新、线路回退和会话失效。使用脱敏夹具，单测不访问真实站点。
- 仓库工具的单元测试和 Makefile 回归放在 `tests/`。运行全量 `make test` 一并执行，命令回归使用临时仓库副本和测试替身。
- `make host-test [PLUGIN=<id>]` 运行插件的 `*.host.test.js`，通过官方 `dev_host` 检查真实 QuickJS。复制示例时，把断言改为该插件的实际能力。配置与真实 AppImage 操作见 [验收指南](acceptance.md)。
- `make manifest PLUGINS="source.a source.b"` 根据显式指定的插件重新生成公开清单。每条记录使用脚本中的 ID、名称、版本和对应 GitHub Raw 地址。发布前检查 README 和清单一致，并按授权决定是否发布。详见 [官方分发指南](https://minireel.github.io/HGhub/docs/developers/distribution.html)。
