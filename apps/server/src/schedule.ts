// Clock times as printed on the program, turned into server time. Spec section 5, "Schedule import".
const ZONE = 'Europe/Bucharest';

const parts = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

/** How far the zone's wall clock is ahead of UTC at that instant. */
function offsetAt(utc: number): number {
  const p = Object.fromEntries(parts.formatToParts(utc).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - utc;
}

/** True for a real calendar date written YYYY-MM-DD. */
export function isDate(night: string): boolean {
  const ms = Date.parse(`${night}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(night) && !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(night);
}

/** By default, a time before noon belongs to the next calendar day, so a 01:00 set stays in its night. */
export function toServerTimeOnNight(night: string, time: string, day?: number): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;
  const hours = Number(match[1]);
  const [y, m, d] = night.split('-').map(Number) as [number, number, number];
  const wall = Date.UTC(y, m - 1, d + (day ?? (hours < 12 ? 1 : 0)), hours, Number(match[2]));
  return wall - offsetAt(wall - offsetAt(wall));
}
