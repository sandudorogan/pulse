// "Busiest moments" on the Analytics page: videos counted per few-minute block.

/** Videos are grouped into blocks of this many minutes. */
export const BLOCK_MIN = 5;
/** The chart always spans at least this many blocks, an hour, so one busy block is one bar. */
export const MIN_BLOCKS = 12;
/** Only the last this many hours with videos are shown. */
const HOURS = 3;

export interface Block {
  /** Start of the block, in ms. */
  at: number;
  count: number;
}

/** Videos per block, oldest first, ending at the newest video's block. Empty with no videos. */
export function busyBlocks(times: number[]): Block[] {
  if (!times.length) return [];
  const size = BLOCK_MIN * 60_000;
  const last = Math.max(...times);
  const end = Math.floor(last / size) * size;
  const from = Math.floor((last - HOURS * 3_600_000) / size) * size;
  const counts = new Map<number, number>();
  for (const t of times) {
    if (t < from) continue;
    const at = Math.floor(t / size) * size;
    counts.set(at, (counts.get(at) ?? 0) + 1);
  }
  const first = Math.min(...counts.keys(), end - (MIN_BLOCKS - 1) * size);
  const list: Block[] = [];
  for (let at = first; at <= end; at += size) list.push({ at, count: counts.get(at) ?? 0 });
  return list;
}
