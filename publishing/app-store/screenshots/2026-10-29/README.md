# 2.2.0 新功能 iPhone 演示图 · 2026-10-29

三张：艺人标签统计、拍切姿势图库、电子切册多选操作。素材供审阅，未上传 App Store Connect。

- 专用设备：`ota-log Store iPhone demo 2026-10-29`，iPhone 18 Pro Max、iOS 27.0，UDID `23F9DD87-A613-40C3-980B-5B72250364B0`。数据写入前确认空库并备份，写入后执行数据库外键和完整性检查。
- App 是 `com.otalog.app.dev` 本地 Debug 容器，内嵌 2.2.0 JS，沿用 2026-10-28 Duo 截图时准备的构建和虚构成年人图片，非 App Store Connect 的提审构建；用于提交前需复核最终构建的界面、功能和图标。
- 标签和姿势图库由 `seed-features.py` 在本次设备中添加；`seed-demo.py` 基于 Duo 工作流的演示数据脚本。图片来自同目录忽略的 `assets/`，原始截图来自实际 App 渲染。状态栏设为 9:41，浅色外观，隐藏开发浮标。
- 采用既有商店模板及配色，通过 `render.cjs` 输出 1320 × 2868 画布，`package.py` 转为 RGB 并校验 PNG、尺寸、ZIP 和哈希。`qa/layout.json` 与 `qa/validation.json` 记录排版边界和文件哈希；三张成品均已逐张查看。
- App Store Connect 当时要求重新登录，未重新核对该账号的实际截图栏位；此尺寸沿用既有 6.9 英寸方案，正式上传前需核对实际栏位。本次只制作额外三张，不改变现有六张及其排序。
- 2026-11-03 经用户明确授权，将三张新功能成品 `ready/zh-Hans/iphone/01-tags.png`、`02-poses.png`、`03-batch.png` 与脚本、本记录一同纳入 Git，作为本次演示图的保存例外。原始截图、数据、图片素材、QA 结果及 ZIP 继续忽略；未上传 App Store Connect。
