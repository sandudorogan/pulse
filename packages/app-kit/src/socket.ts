// Phone side of /ws. Reconnects every 2 s while down and answers pings.
import { WS_PATH, type PhoneToServer, type ServerToPhone } from '@pulse/shared';
import { trimBase, type ServerConfig } from './api';

const RECONNECT_MS = 2_000;

export class PhoneSocket {
  private ws: WebSocket | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private wanted = false;
  connected = false;

  constructor(
    private config: () => ServerConfig,
    private deviceId: () => string,
    private onMessage: (msg: ServerToPhone) => void,
    private onStatus: (connected: boolean) => void,
  ) {}

  wsUrl(): string {
    const base = trimBase(this.config().baseUrl).replace(/^http/, 'ws');
    const q = `role=phone&deviceId=${encodeURIComponent(this.deviceId())}&key=${encodeURIComponent(this.config().key)}`;
    return `${base}${WS_PATH}?${q}`;
  }

  start() {
    this.wanted = true;
    this.open();
  }

  /** Close and open again, for a return to the foreground or a new server address. */
  restart() {
    this.closeSocket();
    this.start();
  }

  stop() {
    this.wanted = false;
    this.closeSocket();
  }

  private open() {
    if (!this.wanted || this.ws) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.wsUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => this.setStatus(true);
    ws.onmessage = (e) => {
      let msg: ServerToPhone;
      try { msg = JSON.parse(String(e.data)); } catch { return; }
      if (msg.type === 'ping') this.send({ type: 'pong' });
      this.onMessage(msg);
    };
    ws.onerror = () => { /* onclose follows */ };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      this.setStatus(false);
      this.scheduleReconnect();
    };
  }

  private send(msg: PhoneToServer) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  private scheduleReconnect() {
    if (!this.wanted || this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.open(); }, RECONNECT_MS);
  }

  private closeSocket() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null; ws.onmessage = null; ws.onopen = null; ws.onerror = null;
      try { ws.close(); } catch { /* already closed */ }
    }
    this.setStatus(false);
  }

  private setStatus(c: boolean) {
    if (this.connected === c) return;
    this.connected = c;
    this.onStatus(c);
  }
}
