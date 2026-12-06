# 插件验收

## 单元测试与真实 QuickJS

先执行 `make check PLUGIN=<id>` 和 `make test PLUGIN=<id>`。单测通过后执行 `make host-test PLUGIN=<id>`。默认使用同级 HGhub 仓库的 `src-tauri/target/debug/examples/dev_host`，也可指定 `DEV_HOST=/绝对路径/dev_host`。

需要构建时，在 HGhub 主仓库按它的本地构建约定准备环境，再构建官方示例目标：

```bash
cargo build --locked --manifest-path src-tauri/crates/hpp/Cargo.toml --example dev_host
```

真实宿主测试使用临时数据目录。示例覆盖导入、推荐、搜索、详情和取流返回值。验证报告记录实际使用的宿主版本或提交，并分别记录单测、真实宿主、真实上游、原生客户端的结果。 [官方调试与验收指南](https://minireel.github.io/HGhub/docs/developers/testing.html)

## 官方 AppImage 隔离验收

```bash
make accept PLUGIN=example.demo
# 使用已有的 HGhub AppImage
make accept PLUGIN=example.demo APPIMAGE=/绝对路径/HGhub.AppImage
```

`make accept` 先跑目标插件单测，通过后再启动 AppImage。默认复用 `.acceptance/appimage/HGhub.AppImage`，缺少时下载官方最新版。若 FUSE 挂载失败，命令会自动以免挂载模式重试。验收数据位于同目录的 `HGhub.AppImage.home/`，可复用它检查重启后的数据。只需准备 AppImage 时，用 `make appimage`，也支持 `APPIMAGE` 参数。

在启动的窗口中：

1. 打开插件中心，用「选择插件文件」导入命令输出的 `plugin.js`，确认插件已就绪。
2. 按指定的站点线路、作品和分集验收。验证播放时观察画面、进度持续前进和拖动后续播。字幕、切集、线路和登录按指定范围检查。
3. 记录客户端版本、插件版本、验证场景及通过、失败或未测结果。

虚构影视源可用「示例影片 → 正片」复测。实际播放前，在插件设置填入有权使用的 HTTPS MP4 地址。

## 一次查看全部插件

```bash
make preview
make preview APPIMAGE=/绝对路径/HGhub.AppImage DEV_HOST=/绝对路径/dev_host
```

命令通过官方 `dev_host` 导入仓库内所有内容源和独立解析器，包括未列入订阅清单的插件。每次使用新的 `.acceptance/preview.*` 隔离目录，随后打开 AppImage。在插件中心的「已安装」查看导入结果。需要逐项验收指定插件时，使用上一节的 `make accept PLUGIN=<id>`。
