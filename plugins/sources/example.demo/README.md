# 虚构影视源

演示首页推荐、搜索、详情和单集播放。固定作品名为「示例影片」，分集名为「正片」。

导入 `plugin.js` 后即可浏览和搜索。验证播放时，在插件设置填写有权使用的 HTTPS MP4 地址。测试不访问该地址，只验证取流返回值。

在仓库根目录运行 `make test PLUGIN=example.demo` 和 `make host-test PLUGIN=example.demo`。
