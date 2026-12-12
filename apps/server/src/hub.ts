// Open WebSockets: which phones are connected, and who to tell what.
import type { ServerToPanel, ServerToPhone } from '@pulse/shared';

/** What the hub needs from a socket. */
export interface Socket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export const PING_EVERY_MS = 15_000;
/** A phone that sends nothing for this long is treated as gone. */
const STALE_AFTER_MS = PING_EVERY_MS * 2 + 5_000;

export function createHub() {
  // A phone can briefly hold two sockets while it reconnects.
  const phones = new Map<string, Map<Socket, number>>();
  const panels = new Set<Socket>();

  return {
    addPhone(deviceId: string, socket: Socket): void {
      const sockets = phones.get(deviceId) ?? new Map<Socket, number>();
      sockets.set(socket, Date.now());
      phones.set(deviceId, sockets);
    },
    heard(deviceId: string, socket: Socket): void {
      phones.get(deviceId)?.set(socket, Date.now());
    },
    removePhone(deviceId: string, socket: Socket): void {
      const sockets = phones.get(deviceId);
      sockets?.delete(socket);
      if (sockets?.size === 0) phones.delete(deviceId);
    },
    isConnected(deviceId: string): boolean {
      return phones.has(deviceId);
    },
    /** True when at least one socket took the message. */
    toPhone(deviceId: string, message: ServerToPhone): boolean {
      const sockets = phones.get(deviceId);
      if (!sockets) return false;
      const data = JSON.stringify(message);
      for (const socket of sockets.keys()) socket.send(data);
      return true;
    },

    toPhones(message: ServerToPhone): void {
      const data = JSON.stringify(message);
      for (const sockets of phones.values()) {
        for (const socket of sockets.keys()) socket.send(data);
      }
    },
    addPanel(socket: Socket): void {
      panels.add(socket);
    },
    removePanel(socket: Socket): void {
      panels.delete(socket);
    },
    toPanels(message: ServerToPanel): void {
      const data = JSON.stringify(message);
      for (const socket of panels) socket.send(data);
    },

    /** Ping every phone and drop the ones that stopped answering. */
    ping(): void {
      const now = Date.now();
      const data = JSON.stringify({ type: 'ping', now } satisfies ServerToPhone);
      for (const sockets of phones.values()) {
        for (const [socket, heardAt] of sockets) {
          if (now - heardAt > STALE_AFTER_MS) socket.close(4000, 'stale');
          else socket.send(data);
        }
      }
    },
  };
}

export type Hub = ReturnType<typeof createHub>;
