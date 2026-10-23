# 技术选型

本文档记录 ota-log 当前技术栈、关键依赖约束和本地构建注意事项。具体版本以 `package.json`、`package-lock.json`、`app.json` 和原生工程配置为准。

## 当前栈

| 层级 | 选型 |
|------|------|
| 框架 | Expo SDK 58 + Expo Router 58 |
| 语言 | TypeScript strict |
| 样式 | inline styles + `useAppTheme()`；系统外观由主题层处理 |
| 数据库 | expo-sqlite |
| 图片 | expo-image-picker + 本地永久 URI |
| 渐变 | expo-linear-gradient |
| 日历 | react-native-calendars |
| 状态管理 | React Context + useReducer |
| UUID | expo-crypto `randomUUID()` |
| Setlist 拖拽 | react-native-draggable-flatlist |

## 关键依赖约束

- `react-native-worklets` 使用 Expo SDK 58 匹配的 0.13.x。
- expo-file-system SDK 58 使用 class-based API：`File`、`Paths`；`File.pickFileAsync()` 返回 `{ canceled, result }`。
- 图标统一通过 `src/components/AppIcon.tsx` 业务名映射到 `@react-native-vector-icons/lucide`。
- 数据库使用 `PRAGMA user_version` 管理 migration，当前版本以 [migrations.ts](../../src/db/migrations.ts) 的 `CURRENT_VERSION` 为准。

## SDK 58 升级

- React Native 0.88、React 19.3；原生工程由 Expo Prebuild 生成，升级后必须重建 development build。
- SDK 58 默认启用 iOS scene 生命周期，不再配置 `ios.enableSceneSupport`。iPhone Duo 继续按窗口宽度布局，折叠、展开及横向安全区需在设备上验收。
- 原生标签栏使用 `expo-router/native-tabs`；离开表单用 `usePreventRemove`，确认离开后解除拦截并调用 `repeat()`。
- `FileHandle.readBytes()` 为异步接口；React Native 组件 ref 使用对应 `*Instance` 类型。

## Android 本地构建

- `android/local.properties` 需要设置本机 Android SDK 路径，例如 `sdk.dir=/path/to/Android/sdk`。
- `android/gradle.properties` 需要设置 `expo.sqlite.enableFTS=true`，强制 expo-sqlite 从源码构建。

## 更新触发

- 升级 Expo SDK、React Native、Reanimated、Worklets 或 expo-sqlite。
- 更换路由、状态管理、图标、数据库、文件系统或构建方案。
- 新增需要本地环境配置的构建步骤。
