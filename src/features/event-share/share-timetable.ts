import { File, Paths } from 'expo-file-system';
import { FontWeight, ImageFormat, Skia } from '@shopify/react-native-skia';
import { shareImageFile } from '../../utils/imageShare';
import { kindNames, priorities, type PlanItem } from '../../utils/timetable';

export async function shareTimetable(title: string, date: string, items: PlanItem[], benefitTimesById: ReadonlyMap<string, readonly string[]>) {
  const height = 234 + items.length * 116;
  const surface = Skia.Surface.MakeOffscreen(1080, height);
  if (!surface) throw new Error('无法创建观演计划图片');
  const canvas = surface.getCanvas();
  const draw = (value: string, x: number, y: number, width: number, size: number, color: string) => {
    const builder = Skia.ParagraphBuilder.Make({ maxLines: 1, ellipsis: '…' });
    builder.pushStyle({
      fontFamilies: ['sans-serif'], locale: 'zh-CN', fontSize: size,
      color: Skia.Color(color), fontStyle: { weight: FontWeight.SemiBold },
    });
    builder.addText(value);
    const paragraph = builder.build();
    paragraph.layout(width);
    paragraph.paint(canvas, x, y);
    paragraph.dispose();
    // Skia's native paragraph builder is released by garbage collection.
    builder.dispose?.();
  };
  const ink = '#241e33';
  const violet = '#7143aa';
  const muted = '#655e71';
  const file = new File(Paths.cache, 'timetable-' + Date.now() + '.jpg');
  try {
    canvas.clear(Skia.Color('#faf8ff'));
    draw('ota_log    /    观演计划      ' + date, 48, 40, 984, 32, violet);
    draw(title, 48, 92, 984, 48, ink);
    items.forEach(({ entry, time, stage }, i) => {
      const y = 194 + i * 116;
      draw(time, 48, y, 330, 30, ink);
      draw(entry.title, 390, y, 642, 36, ink);
      draw(entry.priority ? priorities[entry.priority] : '', 48, y + 49, 310, 26, violet);
      const delay = entry.delay_minutes ? ' · 延迟 ' + entry.delay_minutes + ' 分钟' : '';
      draw(stage + ' · ' + kindNames[entry.kind] + delay, 390, y + 49, 642, 26, muted);
      const benefitTimes = benefitTimesById.get(entry.id);
      if (benefitTimes?.length) {
        draw('特典 ' + benefitTimes.join('、'), 390, y + 81, 642, 22, muted);
      }
    });
    surface.flush();
    const image = surface.makeImageSnapshot();
    try {
      await file.write(image.encodeToBytes(ImageFormat.JPEG, 94));
    } finally {
      image.dispose();
    }
  } finally {
    surface.dispose();
  }
  await shareImageFile(file.uri, '分享观演计划');
}
