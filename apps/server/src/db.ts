// SQLite tables and the few queries the routes need. Spec section 5.
import { Database } from 'bun:sqlite';
import type {
  Delivery, Device, DeviceUpsertRequest, Prompt, PromptMessage,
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
  `);

  function getDevice(id: string): StoredDevice | null {
    const row = db.query<DeviceRow, [string]>('SELECT * FROM devices WHERE id = ?').get(id);
    return row ? toDevice(row) : null;
  }

  return {
    getDevice,
    listDevices(): StoredDevice[] {
      return db.query<DeviceRow, []>('SELECT * FROM devices ORDER BY rowid').all().map(toDevice);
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
    touchDevice(id: string, now: number): void {
      db.query('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(now, id);
    },

    /** Enrolled attendee phones; a master phone is never a prompt target. */
    listTargets(deviceIds?: string[]): StoredDevice[] {
      const all = db
        .query<DeviceRow, []>(
          "SELECT * FROM devices WHERE joined = 1 AND role = 'attendee' ORDER BY rowid",
        )
        .all()
        .map(toDevice);
      return deviceIds ? all.filter((d) => deviceIds.includes(d.id)) : all;
    },
    insertPrompt(p: Prompt, targetIds: string[]): void {
      db.transaction(() => {
        db.query('INSERT INTO prompts VALUES (?, ?, ?, ?, ?, ?)')
          .run(p.promptId, p.kind, p.label, p.showAt, p.expiresAt, p.createdAt);
        const add = db.query(
          "INSERT INTO deliveries (prompt_id, device_id, channel, planned_send_at) VALUES (?, ?, 'ws', ?)",
        );
        for (const id of targetIds) add.run(p.promptId, id, p.createdAt);
      })();
    },
    markSent(promptId: string, deviceId: string, at: number): void {
      db.query('UPDATE deliveries SET sent_at = ? WHERE prompt_id = ? AND device_id = ?')
        .run(at, promptId, deviceId);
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
          WHERE d.device_id = ? AND p.expires_at > ?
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
