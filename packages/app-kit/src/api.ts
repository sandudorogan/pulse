// REST client for apps/server. Pure TypeScript: works in both Expo apps.
import {
  API_PREFIX, KEY_HEADER,
  type AckRequest, type ActivePromptResponse, type Clip, type ClipResponse, type Device, type ClipUploadFields,
  type DevicePatchRequest, type DeviceResponse, type DeviceUpsertRequest,
  type ScheduleImportRequest, type ScheduleImportResponse, type ScheduleResponse, type SegmentResponse,
  type SegmentUploadFields, type TimeResponse,
} from '@pulse/shared';

export interface ServerConfig {
  /** For example https://abc.trycloudflare.com, without a trailing slash. */
  baseUrl: string;
  key: string;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const TIMEOUT_MS = 8_000;
const UPLOAD_TIMEOUT_MS = 120_000;

export function trimBase(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export class PulseApi {
  constructor(private config: () => ServerConfig) {}

  url(path: string): string {
    return trimBase(this.config().baseUrl) + API_PREFIX + path;
  }

  private async request<T>(method: string, path: string, body?: unknown, timeoutMs = TIMEOUT_MS): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
      const headers: Record<string, string> = { [KEY_HEADER]: this.config().key };
      if (body !== undefined && !isForm) headers['content-type'] = 'application/json';
      const res = await fetch(this.url(path), {
        method,
        headers,
        body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new ApiError(res.status, `${method} ${path}: ${res.status} ${await res.text().catch(() => '')}`);
      const text = await res.text();
      return (text ? JSON.parse(text) : undefined) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  time() { return this.request<TimeResponse>('GET', '/time'); }
  upsertDevice(body: DeviceUpsertRequest) { return this.request<DeviceResponse>('POST', '/devices', body); }
  join(deviceId: string) { return this.request<DeviceResponse>('POST', `/devices/${encodeURIComponent(deviceId)}/join`); }
  patchDevice(deviceId: string, body: DevicePatchRequest) {
    return this.request<DeviceResponse>('PATCH', `/devices/${encodeURIComponent(deviceId)}`, body);
  }
  activePrompt(deviceId: string) {
    return this.request<ActivePromptResponse>('GET', `/prompts/active?deviceId=${encodeURIComponent(deviceId)}`);
  }
  ack(promptId: string, body: AckRequest) {
    return this.request<void>('POST', `/prompts/${encodeURIComponent(promptId)}/ack`, body);
  }

  uploadClip(fields: ClipUploadFields, file: Blob) {
    return this.request<ClipResponse>('POST', '/clips', toForm(fields, file), UPLOAD_TIMEOUT_MS);
  }
  uploadSegment(fields: SegmentUploadFields, file: Blob) {
    return this.request<SegmentResponse>('POST', '/segments', toForm(fields, file), UPLOAD_TIMEOUT_MS);
  }
  schedule() { return this.request<ScheduleResponse>('GET', '/schedule'); }
  /** Every clip on the server, oldest first. */
  clips() { return this.request<Clip[]>('GET', '/clips'); }
  devices() { return this.request<Device[]>('GET', '/devices'); }
  /** A media file the server serves outside /api, such as Clip.fileUrl. Fetch it with headers(). */
  fileUrl(path: string): string { return trimBase(this.config().baseUrl) + path; }
  headers(): Record<string, string> { return { [KEY_HEADER]: this.config().key }; }
  importSchedule(body: ScheduleImportRequest) {
    return this.request<ScheduleImportResponse>('POST', '/schedule/import', body);
  }
}

/** `file` must be a real Blob, such as an expo-file-system File: Expo's fetch rejects React Native's { uri } parts. */
function toForm(fields: object, file: Blob): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  form.append('file', file);
  return form;
}
