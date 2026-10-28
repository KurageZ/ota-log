#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

export APP_VARIANT=production
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"

VERSION="$(node -p "require('./app.json').expo.version")"
APK_SOURCE="$PROJECT_ROOT/android/app/build/outputs/apk/release/app-release.apk"
APK_DESTINATION="$PROJECT_ROOT/release/otalog_v${VERSION}.apk"

if [[ ! -f "$PROJECT_ROOT/credentials.json" ]]; then
  echo "✗ 缺少 credentials.json，请先从 EAS 下载 Android 正式签名凭据。" >&2
  exit 1
fi

echo "▶ 同步 Android 正式版配置（v${VERSION}）..."
rtk proxy npx expo prebuild --platform android --no-install
printf '\napply from: rootProject.file("../scripts/android-release-signing.gradle")\n' >> "$PROJECT_ROOT/android/app/build.gradle"

echo "▶ 编译 arm64 release APK..."
cd "$PROJECT_ROOT/android"
rtk proxy ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --console=plain

mkdir -p "$PROJECT_ROOT/release"
cp "$APK_SOURCE" "$APK_DESTINATION"

echo "✓ APK 已保存：$APK_DESTINATION"
