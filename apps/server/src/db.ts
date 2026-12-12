// SQLite tables and the few queries the routes need. Spec section 5.
import { Database } from 'bun:sqlite';
import type {
  AckRequest, Delivery, Device, DevicePatchRequest, DeviceUpsertRequest, Prompt, PromptMessage,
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
    close(): void {
      db.close();
    },
  };
}

export type Store = ReturnType<typeof openStore>;
