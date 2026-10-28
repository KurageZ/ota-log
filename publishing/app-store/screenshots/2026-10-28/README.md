# iPhone Duo 截图 · 2026-10-28

状态：六张成品已生成并通过自动校验，已逐张检查。未上传 App Store Connect。

## 已核对的目标

- App Store Connect：App `6800717486`，iOS 2.2.0，简体中文，iPhone Duo 栏位。
- 已通过 Arc 中已登录的实际产品页面核对：一个 Duo 截图栏位，最多 10 张；接受 `1398 × 2034`、`2034 × 1398`、`2007 × 2853`、`2853 × 2007`。
- 本次计划 6 张：外屏竖屏的产品概览、电子切册、活动计划；内屏竖屏的艺人详情、拍立得日历、年度统计。
- 精确栏位核对记录位于 `qa/asc-slot.json`。Apple 参考：[截图规格](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)、[Duo 准备指南](https://developer.apple.com/iphone-duo/prepare/)。

## 隔离设备与演示数据

- 专用模拟器：`ota-log Store iPhone Duo 2026-10-28`，UDID `C4AD63B8-3334-4A79-982F-D7A1BBCAD00C`，iOS 27.1。
- 数据只写入该专用设备，Bundle ID `com.otalog.app.dev`。播种脚本要求业务表为空，播种前备份空库，播种后检查外键和完整性。
- 图片完整复用 `2026-08-31/assets/`，包括 9 月 8 日更新的三张虚构成年演出者拍立得；图标沿用原商店图标。素材来源和 SHA-256 位于 `qa/assets.json`。
- 4 个虚构艺人／团体、16 场演示活动、29 张拍立得；核验结果位于 `qa/demo-validation.json`。
- 原有三场计划中的活动日期顺延至 2026-11-01、11-07、11-14，以展示当前仍未发生的计划；日历仍选 2026-08-30，统计选 2026 年。
- 源码 Git HEAD：`b3b8fec50c48e7b48458f2d22b87d27aba801e44`；JS 版本 2.2.0，Expo SDK 58。原生容器是 iOS 27.1 SDK 的本地 Debug 构建（Bundle 版本 2.1.0 / Build 1），并内嵌 10:01 从当时工作区导出的 2.2.0 JS（SHA-256 `7dfd5c7556398bac667fc0fce9054214ee46c82ceab93dcb12519c6b2efbade8`）；这不是 App Store Connect 所选的 2.2.0 / Build 19。提审前须核对该发布构建的页面、功能与图标一致。
- 专用临时 App 的 Info.plist 启用了 Expo 本地 bundle，并移除了开发服务自动连接用的 `exp+` scheme；App 业务代码未改动。

## 工具与复现

临时环境 `/private/tmp/ota-store-tools`：Koubou 0.20.0、Pillow 12.3.0、PyYAML 6.0.3、Playwright 1.64.1；运行 `kou setup-html` 安装 Chromium。

使用 `agent-device` 0.21.33 操作并读取页面；三张外屏为折叠竖屏，三张内屏为展开后竖屏（设备方向 landscape-left）。日期和统计周期由实际界面选择。每张原始 PNG 均以 3× 像素密度采集，切册和统计页在系统栏稳定后补拍。`capture.py` 可用深链打开页面并采集，首次打开的系统提示需处理后才能继续。

`build-configs.py` 生成 `export/duo-outer.yaml`、`export/duo-inner.yaml`；模板沿用之前的商店文案和配色，按 Duo 画布重新排版。`package-assets.py` 检查尺寸、RGB、透明通道、排版边界和重叠、哈希与 ZIP 完整性。

所有生成素材、原始截图、QA 数据、成品、预览与 ZIP 由仓库忽略规则排除。只跟踪脚本、模板和本记录。

## 成品与验收

- `ota-log-app-store-iphone-duo-zh-Hans.zip` 包含按 `01–06` 排序的六张 PNG；前 3 张为 `1398 × 2034`，后 3 张为 `2007 × 2853`。App Store Connect 的实际 Duo 栏位接受这两种尺寸。
- `ready/zh-Hans/duo-outer/`、`ready/zh-Hans/duo-inner/` 是对应 PNG；`preview-outer.jpg`、`preview-inner.jpg` 是仅供审阅的总览图。另有分规格 ZIP，通常使用六张合并包即可。
- `qa/validation.json` 保存每张图的 SHA-256、原始截图哈希、尺寸、RGB/透明通道和排版边界检查；ZIP 内容与解压完整性均已验证。已逐张查看最终成品。
- 日历原始截图显示选中的 8 月 30 日及其三张记录，底部照片随原生页面滚动并部分位于浮动导航下方。艺人详情的黑色状态栏字样与深色封面顶部对比偏低，是实际 App 界面；提交前请结合发布构建复核。
- Device Hub 连接超时，因此经用户授权使用 agent-device 在专用 Duo 上操作；演示图及统计数值由 App 实际渲染。


- 采集完成后关闭了专用 Duo、agent-device 会话和本次 8088 Metro 服务。
