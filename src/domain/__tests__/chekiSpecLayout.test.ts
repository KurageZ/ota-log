import { CHEKI_SPECS, fitChekiSpec } from '../chekiSpec';

describe('fitChekiSpec', () => {
  test.each([32, 36, 100, 180])('portrait and landscape have equal area in a %s square', (side) => {
    for (const [portrait, landscape] of [
      ['three_inch_portrait', 'three_inch_landscape'],
      ['five_inch_portrait', 'five_inch_landscape'],
    ] as const) {
      const vertical = fitChekiSpec(portrait, side, side);
      const horizontal = fitChekiSpec(landscape, side, side);
      expect(vertical.width * vertical.height).toBeCloseTo(horizontal.width * horizontal.height);
      expect(vertical.height).toBeCloseTo(side);
      expect(horizontal.width).toBe(side);
    }
  });
  test.each(CHEKI_SPECS)('$id fits within calendar slots without changing its ratio', ({ id, aspectRatio }) => {
    for (const [maxWidth, maxHeight] of [[28, 28], [32, 32], [36, 36], [100, 100], [180, 180]]) {
      const size = fitChekiSpec(id, maxWidth, maxHeight);
      expect(size.width).toBeLessThanOrEqual(maxWidth);
      expect(size.height).toBeLessThanOrEqual(maxHeight + 0.00001);
      expect(size.width / size.height).toBeCloseTo(aspectRatio);
      expect(size.width === maxWidth || Math.abs(size.height - maxHeight) < 0.00001).toBe(true);
    }
  });
});
