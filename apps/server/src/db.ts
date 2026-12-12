// SQLite tables and the few queries the routes need. Spec section 5.
import { Database } from 'bun:sqlite';
import type {
  AckRequest, Clip, ClipListQuery, ClipStatus, Delivery, Device, DevicePatchRequest,
  DeviceUpsertRequest, Prompt, PromptMessage, RejectReason, ScheduleSlot, Segment,
} from '@pulse/shared';

interface DeviceRow {
  id: string; platform: Device['platform']; role: Device['role']; name: string;
  push_token: string | null; joined: number; clock_offset_ms: number;
  sim_delay_ms: number; last_seen_at: number | null;
}
interface PromptRow {
  id: string; kind: Prompt['kind']; label: string;
  show_at: number; expires_at: number; created_at: number;
}
interface DeliveryRow {
  prompt_id: string; device_id: string; channel: Delivery['channel'];
  planned_send_at: number; sent_at: number | null; push_result: string | null;
  received_at: number | null; opened_at: number | null;
}

interface ClipRow {
  id: string; prompt_id: string; device_id: string; recorded_at: number; duration_ms: number;
  late: number; file: string; thumb: string | null; status: ClipStatus; reject_reason: string | null;
  brightness: number | null; ai_json: string | null; uploaded_at: number;
}
interface SegmentRow {
  id: string; device_id: string; seq: number; started_at: number; duration_ms: number;
  file: string; thumb: string | null;
}
interface SlotRow {
  id: string; night: string; stage: string; artist: string; starts_at: number; ends_at: number;
  end_guessed: number; source: ScheduleSlot['source'];
}

export interface Job {
  id: string;
  clipId: string;
  /** Counts the run that is about to start. */
  attempts: number;
}
export interface ClipCheck {
  status: ClipStatus;
  reasons?: RejectReason[];
  description?: string;
  tags?: string[];
}
export interface NewClip {
  id: string; promptId: string; deviceId: string; recordedAt: number; durationMs: number;
  late: boolean; file: string; thumb: string | null; uploadedAt: number;
}
export interface NewSegment {
  id: string; deviceId: string; seq: number; startedAt: number; durationMs: number;
  file: string; thumb: string | null;
}

const toClip = (r: ClipRow): Clip => {
  const ai = r.ai_json ? (JSON.parse(r.ai_json) as { description?: string; tags?: string[] }) : null;
  return {
    id: r.id, promptId: r.prompt_id, deviceId: r.device_id, recordedAt: r.recorded_at,
    durationMs: r.duration_ms, late: r.late === 1, fileUrl: `/files/clips/${r.file}`,
    thumbUrl: r.thumb ? `/files/thumbs/${r.thumb}` : null, status: r.status,
    rejectReasons: r.reject_reason ? JSON.parse(r.reject_reason) : [], brightness: r.brightness,
    description: ai?.description ?? null, tags: ai?.tags ?? [], uploadedAt: r.uploaded_at,
  };
};
const toSegment = (r: SegmentRow): Segment => ({
  id: r.id, deviceId: r.device_id, seq: r.seq, startedAt: r.started_at, durationMs: r.duration_ms,
  fileUrl: `/files/segments/${r.file}`, thumbUrl: r.thumb ? `/files/thumbs/${r.thumb}` : null,
});
const toSlot = (r: SlotRow): ScheduleSlot => ({
  id: r.id, night: r.night, stage: r.stage, artist: r.artist, startsAt: r.starts_at,
  endsAt: r.ends_at, endGuessed: r.end_guessed === 1, source: r.source,
});

/** A device as stored. "connected" is live state and is added by the caller. */
export type StoredDevice = Omit<Device, 'connected'>;

const toDevice = (r: DeviceRow): StoredDevice => ({
  id: r.id, platform: r.platform, role: r.role, name: r.name, pushToken: r.push_token,
  joined: r.joined === 1, clockOffsetMs: r.clock_offset_ms, simDelayMs: r.sim_delay_ms,
  lastSeenAt: r.last_seen_at,
});
const toPrompt = (r: PromptRow): Prompt => ({
  promptId: r.id, kind: r.kind, label: r.label,
  showAt: r.show_at, expiresAt: r.expires_at, createdAt: r.created_at,
});
const toDelivery = (r: DeliveryRow): Delivery => ({
  promptId: r.prompt_id, deviceId: r.device_id, channel: r.channel,
  plannedSendAt: r.planned_send_at, sentAt: r.sent_at, pushResult: r.push_result,
  receivedAt: r.received_at, openedAt: r.opened_at,
});

export function openStore(path: string) {
  const db = new Database(path, { create: true });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY, platform TEXT NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL,
      push_token TEXT, joined INTEGER NOT NULL DEFAULT 0, clock_offset_ms INTEGER NOT NULL,
      sim_delay_ms INTEGER NOT NULL DEFAULT 0, last_seen_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS prompts (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL,
      show_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deliveries (
      prompt_id TEXT NOT NULL, device_id TEXT NOT NULL, channel TEXT NOT NULL,
      planned_send_at INTEGER NOT NULL, sent_at INTEGER, push_result TEXT,
      received_at INTEGER, opened_at INTEGER,
      PRIMARY KEY (prompt_id, device_id)
    );
    CREATE TABLE IF NOT EXISTS clips (
      id TEXT PRIMARY KEY, prompt_id TEXT NOT NULL, device_id TEXT NOT NULL,
      recorded_at INTEGER NOT NULL, duration_ms INTEGER NOT NULL, late INTEGER NOT NULL,
      file TEXT NOT NULL, thumb TEXT, status TEXT NOT NULL DEFAULT 'uploaded',
      reject_reason TEXT, brightness REAL, ai_json TEXT, uploaded_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS segments (
      id TEXT PRIMARY KEY, device_id TEXT NOT NULL, seq INTEGER NOT NULL,
      started_at INTEGER NOT NULL, duration_ms INTEGER NOT NULL, file TEXT NOT NULL, thumb TEXT,
      UNIQUE (device_id, seq)
    );
    CREATE TABLE IF NOT EXISTS schedule_slots (
      id TEXT PRIMARY KEY, night TEXT NOT NULL, stage TEXT NOT NULL, artist TEXT NOT NULL,
      starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, end_guessed INTEGER NOT NULL,
      source TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, type TEXT NOT NULL, ref_id TEXT NOT NULL, state TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0, error TEXT,
      UNIQUE (type, ref_id)
    );
    -- Names typed on the operator page; they win over what the phone sends.
    CREATE TABLE IF NOT EXISTS operator_names (device_id TEXT PRIMARY KEY, name TEXT NOT NULL);
  `);

  const DEVICES = `
    SELECT d.id, d.platform, d.role, COALESCE(n.name, d.name) AS name, d.push_token, d.joined,
           d.clock_offset_ms, d.sim_delay_ms, d.last_seen_at
    FROM devices d LEFT JOIN operator_names n ON n.device_id = d.id`;

  function getDevice(id: string): StoredDevice | null {
    const row = db.query<DeviceRow, [string]>(`${DEVICES} WHERE d.id = ?`).get(id);
    return row ? toDevice(row) : null;
  }

  return {
    getDevice,
    listDevices(): StoredDevice[] {
      return db.query<DeviceRow, []>(`${DEVICES} ORDER BY d.rowid`).all().map(toDevice);
    },
    upsertDevice(d: DeviceUpsertRequest, now: number): void {
      // A missing pushToken keeps the stored one; an explicit null clears it.
      const token = d.pushToken === undefined ? (getDevice(d.id)?.pushToken ?? null) : d.pushToken;
      db.query(`
        INSERT INTO devices (id, platform, role, name, push_token, clock_offset_ms, last_seen_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
        ON CONFLICT(id) DO UPDATE SET
          platform = ?2, role = ?3, name = ?4, push_token = ?5,
          clock_offset_ms = ?6, last_seen_at = ?7
      `).run(d.id, d.platform, d.role, d.name, token, Math.round(d.clockOffsetMs), now);
    },
    joinDevice(id: string): void {
      db.query('UPDATE devices SET joined = 1 WHERE id = ?').run(id);
    },
    patchDevice(id: string, patch: DevicePatchRequest): void {
      if (patch.simDelayMs !== undefined) {
        db.query('UPDATE devices SET sim_delay_ms = ? WHERE id = ?').run(Math.round(patch.simDelayMs), id);
      }
      if (patch.name !== undefined) {
        db.query('INSERT OR REPLACE INTO operator_names VALUES (?, ?)').run(id, patch.name);
      }
    },
    touchDevice(id: string, now: number): void {
      db.query('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(now, id);
    },

    /** Enrolled attendee phones; a master phone is never a prompt target. */
    listTargets(deviceIds?: string[]): StoredDevice[] {
      const all = db
        .query<DeviceRow, []>(`${DEVICES} WHERE d.joined = 1 AND d.role = 'attendee' ORDER BY d.rowid`)
        .all()
        .map(toDevice);
      return deviceIds ? all.filter((d) => deviceIds.includes(d.id)) : all;
    },
    insertPrompt(p: Prompt, targets: { deviceId: string; plannedSendAt: number }[]): void {
      db.transaction(() => {
        db.query('INSERT INTO prompts VALUES (?, ?, ?, ?, ?, ?)')
          .run(p.promptId, p.kind, p.label, p.showAt, p.expiresAt, p.createdAt);
        const add = db.query(
          "INSERT INTO deliveries (prompt_id, device_id, channel, planned_send_at) VALUES (?, ?, 'ws', ?)",
        );
        for (const t of targets) add.run(p.promptId, t.deviceId, t.plannedSendAt);
      })();
    },
    markSent(promptId: string, deviceId: string, at: number): void {
      db.query('UPDATE deliveries SET sent_at = COALESCE(sent_at, ?) WHERE prompt_id = ? AND device_id = ?')
        .run(at, promptId, deviceId);
    },
    /** A failed push records why, and does not count as sent. */
    markPushed(promptId: string, deviceId: string, result: string, at: number): void {
      db.query(`
        UPDATE deliveries SET channel = 'fcm', push_result = ?1,
          sent_at = CASE WHEN ?1 = 'ok' THEN COALESCE(sent_at, ?2) ELSE sent_at END
        WHERE prompt_id = ?3 AND device_id = ?4
      `).run(result, at, promptId, deviceId);
    },
    getDelivery(promptId: string, deviceId: string): Delivery | null {
      const row = db
        .query<DeliveryRow, [string, string]>('SELECT * FROM deliveries WHERE prompt_id = ? AND device_id = ?')
        .get(promptId, deviceId);
      return row ? toDelivery(row) : null;
    },
    /** Keeps the first time of each kind. */
    ack(promptId: string, { deviceId, type, at }: AckRequest): void {
      const column = type === 'received' ? 'received_at' : 'opened_at';
      db.query(`UPDATE deliveries SET ${column} = COALESCE(${column}, ?) WHERE prompt_id = ? AND device_id = ?`)
        .run(Math.round(at), promptId, deviceId);
    },
    listPrompts(): Prompt[] {
      return db
        .query<PromptRow, []>('SELECT * FROM prompts ORDER BY created_at DESC, rowid DESC')
        .all()
        .map(toPrompt);
    },
    getPrompt(id: string): Prompt | null {
      const row = db.query<PromptRow, [string]>('SELECT * FROM prompts WHERE id = ?').get(id);
      return row ? toPrompt(row) : null;
    },
    listDeliveries(promptId: string): Delivery[] {
      return db
        .query<DeliveryRow, [string]>('SELECT * FROM deliveries WHERE prompt_id = ? ORDER BY rowid')
        .all(promptId)
        .map(toDelivery);
    },
    /** The newest prompt that is still open and was aimed at this phone. */
    activePrompt(deviceId: string, now: number): PromptMessage | null {
      const row = db
        .query<PromptRow, [string, number]>(`
          SELECT p.* FROM prompts p
          JOIN deliveries d ON d.prompt_id = p.id
          WHERE d.device_id = ?1 AND p.expires_at > ?2 AND d.planned_send_at <= ?2
          ORDER BY p.created_at DESC, p.rowid DESC LIMIT 1
        `)
        .get(deviceId, now);
      if (!row) return null;
      const { createdAt: _createdAt, ...message } = toPrompt(row);
      return message;
    },
    getClip(id: string): Clip | null {
      const row = db.query<ClipRow, [string]>('SELECT * FROM clips WHERE id = ?').get(id);
      return row ? toClip(row) : null;
    },
    insertClip(c: NewClip): void {
      db.query(`
        INSERT OR IGNORE INTO clips
          (id, prompt_id, device_id, recorded_at, duration_ms, late, file, thumb, uploaded_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(c.id, c.promptId, c.deviceId, c.recordedAt, c.durationMs, c.late ? 1 : 0, c.file, c.thumb, c.uploadedAt);
    },
    setClipStatus(id: string, status: ClipStatus): void {
      db.query('UPDATE clips SET status = ? WHERE id = ?').run(status, id);
    },
    listClips(f: ClipListQuery): Clip[] {
      const where: string[] = [];
      const args: (string | number)[] = [];
      const add = (sql: string, value: string | number) => {
        where.push(sql);
        args.push(value);
      };
      if (f.promptId) add('prompt_id = ?', f.promptId);
      if (f.from !== undefined) add('recorded_at >= ?', f.from);
      if (f.to !== undefined) add('recorded_at <= ?', f.to);
      if (f.status) add('status = ?', f.status);
      if (f.late !== undefined) add('late = ?', f.late ? 1 : 0);
      // Searches the AI check's description and tags; % and _ are plain characters here.
      if (f.q) add("instr(lower(coalesce(ai_json, '')), lower(?)) > 0", f.q);
      const order = { time: 'recorded_at', brightness: 'brightness DESC', duration: 'duration_ms DESC' }[f.sort ?? 'time'];
      const sql = `SELECT * FROM clips ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${order}, id`;
      return db.query<ClipRow, (string | number)[]>(sql).all(...args).map(toClip);
    },
    /** A person's Keep or Reject that came first is left alone, but the model's description
     * and tags are saved either way, so search and the clip view still have them. */
    setClipCheck(id: string, check: ClipCheck): void {
      db.transaction(() => {
        db.query(`
          UPDATE clips SET status = ?1, reject_reason = ?2
          WHERE id = ?3 AND status = 'uploaded'
        `).run(check.status, check.reasons ? JSON.stringify(check.reasons) : null, id);
        if (check.description !== undefined) {
          db.query('UPDATE clips SET ai_json = ? WHERE id = ?')
            .run(JSON.stringify({ description: check.description, tags: check.tags }), id);
        }
      })();
    },
    setClipBrightness(id: string, brightness: number): void {
      db.query('UPDATE clips SET brightness = ? WHERE id = ?').run(brightness, id);
    },
    addJob(clipId: string): void {
      db.query("INSERT OR IGNORE INTO jobs (id, type, ref_id, state) VALUES (?, 'clip_check', ?, 'queued')")
        .run(crypto.randomUUID(), clipId);
    },
    /** The oldest waiting clip check, marked as running. */
    takeJob(): Job | null {
      const row = db
        .query<{ id: string; ref_id: string; attempts: number }, []>(`
          UPDATE jobs SET state = 'running', attempts = attempts + 1
          WHERE id = (SELECT id FROM jobs WHERE type = 'clip_check' AND state = 'queued' ORDER BY rowid LIMIT 1)
          RETURNING id, ref_id, attempts
        `)
        .get();
      return row ? { id: row.id, clipId: row.ref_id, attempts: row.attempts } : null;
    },
    endJob(id: string, state: 'done' | 'waiting' | 'failed', error: string | null): void {
      db.query('UPDATE jobs SET state = ?, error = ? WHERE id = ?').run(state, error, id);
    },
    queueJob(id: string): void {
      db.query("UPDATE jobs SET state = 'queued' WHERE id = ?").run(id);
    },
    /** After a restart: unfinished jobs run again, and clips without one get one. */
    resumeJobs(): void {
      // The interrupted run does not count as an attempt.
      db.query("UPDATE jobs SET state = 'queued', attempts = attempts - 1 WHERE state = 'running'").run();
      db.query("UPDATE jobs SET state = 'queued' WHERE state = 'waiting'").run();
      db.query(`
        INSERT OR IGNORE INTO jobs (id, type, ref_id, state)
        SELECT lower(hex(randomblob(16))), 'clip_check', id, 'queued' FROM clips WHERE status = 'uploaded'
      `).run();
    },
    hasClip(promptId: string, deviceId: string): boolean {
      return db.query('SELECT 1 FROM clips WHERE prompt_id = ? AND device_id = ?').get(promptId, deviceId) !== null;
    },

    findSegment(deviceId: string, seq: number): Segment | null {
      const row = db
        .query<SegmentRow, [string, number]>('SELECT * FROM segments WHERE device_id = ? AND seq = ?')
        .get(deviceId, seq);
      return row ? toSegment(row) : null;
    },
    insertSegment(s: NewSegment): void {
      db.query('INSERT OR IGNORE INTO segments VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(s.id, s.deviceId, s.seq, s.startedAt, s.durationMs, s.file, s.thumb);
    },
    listSegments(): Segment[] {
      return db.query<SegmentRow, []>('SELECT * FROM segments ORDER BY started_at, seq').all().map(toSegment);
    },

    replaceNight(night: string, slots: ScheduleSlot[]): void {
      db.transaction(() => {
        db.query('DELETE FROM schedule_slots WHERE night = ?').run(night);
        const add = db.query('INSERT INTO schedule_slots VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        for (const s of slots) {
          add.run(s.id, s.night, s.stage, s.artist, s.startsAt, s.endsAt, s.endGuessed ? 1 : 0, s.source);
        }
      })();
    },
    listSchedule(night?: string): ScheduleSlot[] {
      const sql = 'SELECT * FROM schedule_slots';
      const rows = night
        ? db.query<SlotRow, [string]>(`${sql} WHERE night = ? ORDER BY starts_at, stage`).all(night)
        : db.query<SlotRow, []>(`${sql} ORDER BY starts_at, stage`).all();
      return rows.map(toSlot);
    },
    close(): void {
      db.close();
    },
  };
}

export type Store = ReturnType<typeof openStore>;
