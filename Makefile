# 无参数时展示中文帮助。通过环境变量传参，保留带空格的本地路径。
.DEFAULT_GOAL := help
export ID PLUGIN PLUGINS DEV_HOST APPIMAGE

.PHONY: help new check test host-test manifest appimage accept
help:
	@printf '%s\n' \
		'HGhub 插件开发工具' \
		'' \
		'开发与测试' \
		'  make new ID=<插件ID>           从虚构影视源创建内容源骨架' \
		'  make check [PLUGIN=<插件ID>]   检查插件文件、元信息和订阅清单' \
		'  make test [PLUGIN=<插件ID>]    运行单元测试' \
		'  make host-test [PLUGIN=<插件ID>] [DEV_HOST=<路径>]' \
		'                                使用官方 dev_host 运行真实 QuickJS 测试' \
		'  省略 PLUGIN 时，check、test 和 host-test 检查或测试全部插件。' \
		'' \
		'分发' \
		'  make manifest PLUGINS="插件ID1 插件ID2"' \
		'                                用指定插件重新生成本地订阅清单' \
		'' \
		'桌面验收' \
		'  make appimage [APPIMAGE=<路径>]' \
		'                                准备 AppImage，本地缺少时下载官方最新版' \
		'  make accept PLUGIN=<插件ID> [APPIMAGE=<路径>]' \
		'                                单测通过后，以独立 home 启动 AppImage' \
		'  APPIMAGE 用于指定已有的本地文件。操作步骤见 docs/acceptance.md。' \
		'' \
		'直接运行 make 也会显示此帮助。'

# 骨架、元信息和清单涉及读写 JS/JSON，各自交由专用脚本。
new:
	@node tools/new-plugin.js

check:
	@node tools/check-plugins.js

# 按插件目录收集测试。单测跳过宿主专用文件，避免依赖外部 dev_host。
test:
	@set -eu; \
		set --; \
		for dir in plugins/sources/* plugins/resolvers/*; do \
			[ -d "$$dir" ] || continue; \
			id=$${dir##*/}; \
			[ -z "$$PLUGIN" ] || [ "$$id" = "$$PLUGIN" ] || continue; \
			count=$$#; \
			for file in "$$dir"/tests/*.test.js; do \
				[ -f "$$file" ] || continue; \
				case "$$file" in *.host.test.js) continue ;; esac; \
				set -- "$$@" "$$file"; \
			done; \
			[ "$$#" -gt "$$count" ] || { printf '插件缺少单元测试：%s\n' "$$id" >&2; exit 1; }; \
		done; \
		[ "$$#" -gt 0 ] || { printf '没有找到插件单元测试：%s\n' "$$PLUGIN" >&2; exit 1; }; \
		if [ -z "$$PLUGIN" ]; then set -- "$$@" tests/*.test.js; fi; \
		node --test "$$@"

# 只执行宿主测试。默认使用同级 HGhub 的 dev_host，也接受显式路径。
host-test:
	@set -eu; \
		set --; \
		for dir in plugins/sources/* plugins/resolvers/*; do \
			[ -d "$$dir" ] || continue; \
			id=$${dir##*/}; \
			[ -z "$$PLUGIN" ] || [ "$$id" = "$$PLUGIN" ] || continue; \
			count=$$#; \
			for file in "$$dir"/tests/*.host.test.js; do \
				[ -f "$$file" ] || continue; \
				set -- "$$@" "$$file"; \
			done; \
			[ "$$#" -gt "$$count" ] || { printf '插件缺少真实宿主测试：%s\n' "$$id" >&2; exit 1; }; \
		done; \
		[ "$$#" -gt 0 ] || { printf '没有找到插件宿主测试：%s\n' "$$PLUGIN" >&2; exit 1; }; \
		DEV_HOST="$${DEV_HOST:-../HGhub/src-tauri/target/debug/examples/dev_host}" node --test "$$@"

manifest:
	@node tools/generate-manifest.js

# 准备阶段只复用或下载文件，启动由验收目标控制。
appimage:
	@node tools/appimage.js

# 顺序执行校验、单测、准备和启动，任一步失败都不进入下一步。
# 启动时将 HOME 与 XDG 数据路径指向同一个便携目录。
accept:
	@test -n "$$PLUGIN" || { printf '%s\n' '请用 PLUGIN 指定待验收插件' >&2; exit 1; }
	@$(MAKE) --no-print-directory check
	@$(MAKE) --no-print-directory test
	@$(MAKE) --no-print-directory appimage
	@set -eu; \
		for dir in plugins/sources/* plugins/resolvers/*; do \
			if [ "$${dir##*/}" = "$$PLUGIN" ] && [ -f "$$dir/plugin.js" ]; then \
				printf '请在插件中心导入：%s/%s/plugin.js\n' "$$PWD" "$$dir"; \
				break; \
			fi; \
		done; \
		cd .acceptance/appimage; \
		export HOME="$$PWD/HGhub.AppImage.home" \
			XDG_CONFIG_HOME="$$PWD/HGhub.AppImage.home/config" \
			XDG_DATA_HOME="$$PWD/HGhub.AppImage.home/data" \
			XDG_CACHE_HOME="$$PWD/HGhub.AppImage.home/cache" \
			XDG_STATE_HOME="$$PWD/HGhub.AppImage.home/state" \
			TMPDIR="$$PWD/HGhub.AppImage.home/tmp"; \
		unset APPIMAGE; \
		exec ./HGhub.AppImage
