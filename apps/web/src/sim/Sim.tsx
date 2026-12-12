// The batch plan for a large crowd, worked out in the browser. No server calls.
import { BATCH_SIZE, MAX_PROMPTS_PER_NIGHT, planBatches, type Plan } from '@pulse/shared';
import { useMemo, useState } from 'react';
import { card, control, heading, Shell, useServerNow } from '../ui';
import { BarChart, hhmm } from './Chart';
import { MINUTE, uploadsPerMinute } from './simulate';

const DEFAULTS = {
  users: '30000', batchSize: String(BATCH_SIZE), maxPerUser: String(MAX_PROMPTS_PER_NIGHT),
  start: '18:00', end: '02:00', keys: '22:00, 00:00', random: '14', seed: '1',
};
type Fields = typeof DEFAULTS;

/** "HH:MM" on the night that starts today at `start`; earlier times are after midnight. */
function onNight(text: string, start: number | null): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  const at = new Date();
  at.setHours(Number(match[1]), Number(match[2]), 0, 0);
  if (start !== null && at.getTime() < start) at.setDate(at.getDate() + 1);
  return at.getTime();
}

function whole(text: string, min: number, max: number): number | null {
  const n = Number(text);
  return text.trim() && Number.isInteger(n) && n >= min && n <= max ? n : null;
}

interface Result {
  plan: Plan;
  start: number;
  end: number;
  uploads: number[];
  atOnce: number;
  total: number;
}

function simulate(f: Fields): Result | string {
  const users = whole(f.users, 1, 500_000);
  const batchSize = whole(f.batchSize, 100, 500_000);
  const maxPerUser = whole(f.maxPerUser, 1, MAX_PROMPTS_PER_NIGHT);
  const randomMoments = whole(f.random, 0, 200);
  const seed = whole(f.seed, 0, 1_000_000_000);
  if (users === null) return 'Users must be a whole number up to 500,000.';
  if (batchSize === null) return 'Batch size must be a whole number of at least 100.';
  if (maxPerUser === null) return `Max prompts must be 1 to ${MAX_PROMPTS_PER_NIGHT}.`;
  if (randomMoments === null) return 'Random moments must be 0 to 200.';
  if (seed === null) return 'Seed must be a whole number.';

  const start = onNight(f.start, null);
  const end = start === null ? null : onNight(f.end, start);
  if (start === null || end === null || end <= start) return 'The night needs a start and a later end, as HH:MM.';
  const keyMoments: number[] = [];
  for (const text of f.keys.split(',').filter((t) => t.trim())) {
    const at = onNight(text, start);
    if (at === null || at > end) return `Key moment "${text.trim()}" is not a time inside the night.`;
    keyMoments.push(at);
  }

  const plan = planBatches({ users, batchSize, maxPerUser, nightStart: start, nightEnd: end, keyMoments, randomMoments, seed });
  const uploads = uploadsPerMinute(plan.moments, start, seed);
  // The same crowd asked in one go, for comparison.
  const atOnce = uploadsPerMinute([{ time: start, size: users }], start, seed);
  return {
    plan, start, end, uploads,
    atOnce: Math.max(0, ...atOnce),
    total: uploads.reduce((sum, n) => sum + n, 0),
  };
}

const number = (n: number) => n.toLocaleString('en-GB');

export function Sim() {
  const [fields, setFields] = useState(DEFAULTS);
  const result = useMemo(() => simulate(fields), [fields]);
  const now = useServerNow('');
  const field = (name: keyof Fields, label: string) => (
    <label className="block text-sm text-muted">
      {label}
      <input
        className={`${control} mt-1 block w-full text-ink`}
        inputMode={name === 'start' || name === 'end' || name === 'keys' ? 'text' : 'numeric'}
        value={fields[name]}
        onChange={(e) => setFields({ ...fields, [name]: e.target.value })}
      />
    </label>
  );

  return (
    <Shell title="Simulation" now={now}>
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="space-y-3 border-b border-line p-6 md:w-72 md:border-b-0 md:border-r">
          <h2 className={heading}>Inputs</h2>
          {field('users', 'Users')}
          {field('batchSize', 'Batch size')}
          {field('maxPerUser', 'Max prompts per person')}
          <div className="grid grid-cols-2 gap-3">
            {field('start', 'Night from')}
            {field('end', 'to')}
          </div>
          {field('keys', 'Key moments')}
          {field('random', 'Random moments')}
          {field('seed', 'Seed')}
          <button type="button" className={`${control} text-sm`} onClick={() => setFields(DEFAULTS)}>
            Reset
          </button>
        </aside>
        <main className="min-w-0 flex-1 space-y-7 p-6">
          {typeof result === 'string' ? (
            <p role="alert" className="text-danger">{result}</p>
          ) : (
            <Results result={result} />
          )}
        </main>
      </div>
    </Shell>
  );
}

function Results({ result }: { result: Result }) {
  const { plan, start, end, uploads } = result;
  const { coverage } = plan;
  const busiest = Math.max(0, ...uploads);
  const reached = coverage.reached === 1 ? '100 %' : `${Math.floor(coverage.reached * 1000) / 10} %`;
  const planBars = plan.moments.map((m) => ({
    time: m.time,
    value: m.size,
    mark: m.kind === 'key' ? 'KEY' : undefined,
    detail: `${m.kind} moment · batch ${m.batch + 1} · ${number(m.size)} people`,
  }));
  const uploadBars = uploads.map((n, i) => ({ time: start + i * MINUTE, value: n, detail: `${number(n)} uploads in this minute` }));
  const uploadsEnd = Math.max(end, start + uploads.length * MINUTE);

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Count label="Reached" value={reached} />
        <Count
          label="Prompts per person"
          value={coverage.avgPerUser.toFixed(1)}
          note={`fewest ${coverage.minPerUser}, most ${coverage.maxPerUser}`}
        />
        <Count label="Busiest minute" value={number(busiest)} note={`${number(result.atOnce)} if all were asked at once`} />
        <Count label="Uploads" value={number(result.total)} note="1 in 10 films" />
      </dl>

      <section>
        <h2 className={heading}>Batch plan · people prompted per moment</h2>
        <div className={`${card} p-4`}>
          {plan.moments.length ? (
            <BarChart label="People prompted per moment" bars={planBars} from={start} to={end} color="var(--color-accent)" barWidth={8} />
          ) : (
            <p className="text-muted">No moments to plan.</p>
          )}
          {plan.skipped > 0 && (
            <p className="text-sm text-warn">
              {plan.skipped} moment{plan.skipped > 1 ? 's' : ''} left out: nobody could take one without breaking the 30-minute
              gap or the nightly limit.
            </p>
          )}
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-muted">Show as a table</summary>
            <table className="mt-2 w-full max-w-md text-left tabular-nums">
              <thead className="text-muted">
                <tr><th>Time</th><th>Moment</th><th>Batch</th><th>People</th></tr>
              </thead>
              <tbody>
                {plan.moments.map((m, i) => (
                  <tr key={i} className="border-t border-line">
                    <td>{hhmm(m.time)}</td><td>{m.kind}</td><td>{m.batch + 1}</td><td>{number(m.size)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      </section>

      <section>
        <h2 className={heading}>Uploads per minute</h2>
        <div className={`${card} p-4`}>
          <BarChart label="Uploads per minute" bars={uploadBars} from={start} to={uploadsEnd} color="var(--color-clip)" />
          <p className="text-sm text-muted">Simulated: 1 in 10 of each batch films, and uploads after about 3 minutes on average.</p>
        </div>
      </section>
    </>
  );
}

function Count({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className={`${card} p-4`}>
      <dt className="text-xs font-semibold uppercase tracking-widest text-muted">{label}</dt>
      <dd className="mt-1 text-3xl font-bold">{value}</dd>
      {note && <dd className="text-sm text-muted">{note}</dd>}
    </div>
  );
}
