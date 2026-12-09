import type { ComponentRef } from 'react';
import { findNodeHandle, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { FilterMode, ImageFormat, MipmapMode, Skia } from '@shopify/react-native-skia';

export async function capturePoster(view: ComponentRef<typeof View> | null) {
  const tag = findNodeHandle<typeof View>(view ?? undefined);
  if (tag == null) throw new Error('年度总结画面尚未就绪');
  const image = await Skia.Image.MakeImageFromViewTag(tag);
  if (!image) throw new Error('无法读取年度总结画面');
  try {
    const file = new File(Paths.cache, 'yearbook-' + randomUUID() + '.jpg');
    const surface = Skia.Surface.MakeOffscreen(1080, 1800);
    if (!surface) throw new Error('无法创建年度总结画布');
    try {
      surface.getCanvas().drawImageRectOptions(image, Skia.XYWHRect(0, 0, image.width(), image.height()),
        Skia.XYWHRect(0, 0, 1080, 1800), FilterMode.Linear, MipmapMode.None);
      surface.flush();
      const poster = surface.makeImageSnapshot();
      try {
        file.write(poster.encodeToBytes(ImageFormat.JPEG, 94));
      } finally {
        poster.dispose();
      }
    } finally {
      surface.dispose();
    }
    return file.uri;
  } finally {
    image.dispose();
  }
}
