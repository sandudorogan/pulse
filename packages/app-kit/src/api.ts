// REST client for apps/server. Pure TypeScript: works in both Expo apps.
import {
  API_PREFIX, KEY_HEADER,
  type AckRequest, type ActivePromptResponse, type ClipResponse, type ClipUploadFields,
  type DevicePatchRequest, type DeviceResponse, type DeviceUpsertRequest,
  type ScheduleImportRequest, type ScheduleImportResponse, type SegmentResponse,
  type SegmentUploadFields, type TimeResponse,
} from '@pulse/shared';

export interface ServerConfig {
  /** For example https://abc.trycloudflare.com, without a trailing slash. */
  baseUrl: string;
  key: string;
}

/** A local file as React Native's FormData expects it. */
export interface UploadFile { uri: string; name: string; type: string }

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

  uploadClip(fields: ClipUploadFields, file: UploadFile) {
    return this.request<ClipResponse>('POST', '/clips', toForm(fields, file), UPLOAD_TIMEOUT_MS);
  }
  uploadSegment(fields: SegmentUploadFields, file: UploadFile) {
    return this.request<SegmentResponse>('POST', '/segments', toForm(fields, file), UPLOAD_TIMEOUT_MS);
  }
  importSchedule(body: ScheduleImportRequest) {
    return this.request<ScheduleImportResponse>('POST', '/schedule/import', body);
  }
}

function toForm(fields: object, file: UploadFile): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  // React Native's FormData takes { uri, name, type } for a file part.
  form.append('file', file as unknown as Blob);
  return form;
}
