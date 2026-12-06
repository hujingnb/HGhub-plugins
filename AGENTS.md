# HGhub 插件仓库维护约定

## 官方依据

- 开始开发前读 [HGhub 开发者文档](https://minireel.github.io/HGhub/docs/developers/index.html) 和 [当前支持状态](https://minireel.github.io/HGhub/docs/developers/status.html)。更改能力、模型、宿主 API 或媒体行为前读相关 HPP 章节。需要 Agent 技能时使用项目级 `.agents/skills/hghub-plugin-dev/`，其来源为 [HGhub 官方技能包](https://minireel.github.io/HGhub/docs/developers/agent.html)。
- 参考仓库的 `docs/development.md` 和 `docs/acceptance.md` 执行开发及验收。

## 插件和测试

- 每个内容源放在 `plugins/sources/<meta.id>/`。只有独立供宿主选用的解析器才放在 `plugins/resolvers/<meta.id>/`。插件目录包含单文件 `plugin.js`、README 和测试。插件 ID 全仓唯一，版本独立维护。
- 根据站点实际能力实现方法，保持作品、播放列表、分集 ID 稳定。测试夹具和报告须脱敏，账号、Cookie、令牌和签名 URL 留在验收环境中。
- 所有新增或修改的手写逻辑都要有完善的注释和单元测试，涵盖插件、工具脚本、辅助模块与 Makefile。注释说明职责、关键约束、边界条件和有副作用的步骤。测试覆盖正常、边界、失败路径和本次回归。对命令编排另用临时目录和测试替身覆盖实际入口，测试不得依赖真实站点或桌面会话。先跑 `make check` 和 `make test`，再用 `make host-test` 验证官方 QuickJS 宿主。真实上游与 AppImage 验收按用户指定的范围执行，四类结果分别记录。AppImage 通过 `make appimage` 准备，通过 `make accept PLUGIN=<id>` 跑单测并隔离启动。

## 公开 README 与分发

- 根 README 面向插件使用者，包含项目用途、HGhub 项目地址、插件表格和订阅方式。插件表说明 ID、用途、能力、获取入口和最短使用步骤，注明演示用途与配置、登录要求。
- 新增、移除插件，或修改用途、兼容要求、使用步骤时，同步更新 README。文档与文件链接用对应的 GitHub 仓库地址。订阅使用本仓库 `manifest/manifest.json` 的 GitHub Raw 直链。
- `make manifest` 只收录明确指定的待分发插件。核对 ID、版本和 URL，示例默认不进入清单。生成文件在本地完成，发布和推送按用户授权执行。
