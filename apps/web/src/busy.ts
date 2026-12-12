// "Busiest moments" on the Analytics page: videos counted per block of time.

export interface Block {
  /** Start of the block, in ms. */
  at: number;
  count: number;
}

/** Videos per block of `blockMs` from `from` to `to`, oldest first, every block shown, empty ones too. */
export function busyBlocks(times: number[], from: number, to: number, blockMs: number): Block[] {
  if (to < from) return [];
  const first = Math.floor(from / blockMs) * blockMs;
  const last = Math.floor(to / blockMs) * blockMs;
  const counts = new Map<number, number>();
  for (const t of times) {
    if (t < from || t > to) continue;
    const at = Math.floor(t / blockMs) * blockMs;
    counts.set(at, (counts.get(at) ?? 0) + 1);
  }
  const list: Block[] = [];
  for (let at = first; at <= last; at += blockMs) list.push({ at, count: counts.get(at) ?? 0 });
  return list;
}

/** A block size that gives a readable number of bars for the window. */
export function blockFor(windowMs: number): number {
  const min = 60_000;
  if (windowMs <= 30 * min) return min;
  if (windowMs <= 60 * min) return 2 * min;
  return 10 * min;
}
