/** Pack photos in order, choosing each row's height nearest the target without cropping. */
export function chunkJustifiedRows<T>(
  records: T[], availableWidth: number, targetHeight: number, gap: number,
  aspectRatio: (item: T) => number,
): T[][] {
  const rows: T[][] = [];
  let start = 0;
  while (start < records.length) {
    let ratioSum = 0;
    let previousHeight = Infinity;
    let end = start;
    for (; end < records.length; end++) {
      ratioSum += aspectRatio(records[end]);
      const height = (availableWidth - (end - start) * gap) / ratioSum;
      if (height <= targetHeight) {
        if (end === start || targetHeight - height <= previousHeight - targetHeight) end++;
        break;
      }
      previousHeight = height;
    }
    rows.push(records.slice(start, end));
    start = end;
  }
  return rows;
}
