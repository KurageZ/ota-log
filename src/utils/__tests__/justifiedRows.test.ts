import { chunkJustifiedRows } from '../justifiedRows';

describe('reference image justified rows', () => {
  test.each([280, 361, 632, 1056])('preserves ratios, order and bounds at width %i', (width) => {
    const ratios = [0.5, 1.5, 1, 0.7, 8, 0.05, 2, 1.3];
    const rows = chunkJustifiedRows(ratios, width, 160, 8, ratio => ratio);
    expect(rows.flat()).toEqual(ratios);
    rows.forEach((row, index) => {
      const fitted = (width - (row.length - 1) * 8) / row.reduce((sum, ratio) => sum + ratio, 0);
      const height = index === rows.length - 1 ? Math.min(160, fitted) : fitted;
      expect(height).toBeGreaterThan(0);
      const used = row.reduce((sum, ratio) => sum + height * ratio, 0) + (row.length - 1) * 8;
      expect(used).toBeLessThanOrEqual(width + 0.00001);
    });
  });
  test('handles an empty library', () => {
    expect(chunkJustifiedRows([], 360, 160, 8, () => 1)).toEqual([]);
  });
});
