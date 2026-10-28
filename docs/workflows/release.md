# 发版工作流

本文档记录 ota-log 的项目发版流程。结合当前 diff、上一版本 tag 和用户已授权的范围执行；本地版本整理、构建、上传和正式发布分别按任务范围完成。

## 步骤

1. 检查当前工作区，确认哪些改动属于本次发版。
2. 根据 Conventional Commits 和上一版本 tag 判断版本号。
3. 同步版本文件：
   - `package.json`
   - `package-lock.json`
   - `app.json`（含 Android `versionCode`）
   - `CHANGELOG.md`
   - `src/utils/appInfo.ts`（`APP_VERSION_LABEL`，关于页自动引用）
4. 运行验证：
   - `npx tsc --noEmit`
   - `npm test -- --runInBand`
   - 必要时运行平台相关构建或 smoke test
5. 核对 release notes；若产品介绍变化，同时核对 About 页文案。用户已授权本地提交与 tag 时继续执行；仅在版本范围存在实质歧义或下一步未获授权时请求确认。
6. 提交 release commit。
7. 创建 git tag。
8. 报告版本、commit、tag 和验证结果；仅列出尚未完成且与本次交付相关的验证。

本地整理完成标准：版本文件一致、相关验证通过，且授权范围内的 commit/tag 已创建。构建、上传或正式发布只有在任务包含这些步骤时才继续；未包含时不等待外部审核。

## 文案规则

- commit message 第一行使用英文 Conventional Commits。
- 版本发布说明维护在 `CHANGELOG.md`；`app/about.tsx` 展示产品介绍，仅在介绍内容变化时更新。
- 官网更新日志维护在 `publishing/website/changelog/index.html`，依据 `CHANGELOG.md` 同步正式版本的日期与用户可感知的变化；省略内部实现细节，并运行 `rtk proxy ./scripts/deploy-website.sh --check-only` 校验本地链接。

## 注意事项

- 发版提交只包含发版相关文件，不吸收无关工作区改动。
- 有未提交原型、临时脚本或本地排查文件时，先确认是否属于本次发版范围。
- tag 只在 release commit 成功后创建。

## 本地 Android APK

- 运行 `rtk proxy ./scripts/build-android-release.sh`，同步 production 原生配置、编译仅含 `arm64-v8a` 的 release APK，并保存为 `release/otalog_v<版本>.apk`。版本号读取 `app.json` 的 `expo.version`，例如 `release/otalog_v2.2.0.apk`；目录自动创建，同版本产物覆盖同名文件，APK 不纳入 Git。
- 本机需安装项目依赖、Java、Android SDK 和 `rtk`。SDK 路径优先使用 `ANDROID_HOME`，其次是 `ANDROID_SDK_ROOT`，默认使用 macOS 的 `~/Library/Android/sdk`。
- release 使用 EAS 的 Android 正式签名。首次在本机配置时，通过 `eas credentials -p android` 选择 production，再选择 `credentials.json` 下载凭据。`credentials.json` 和 `credentials/` 已排除在 Git 之外，须妥善保管；缺少凭据时脚本会停止，不会回退到 debug 签名。
