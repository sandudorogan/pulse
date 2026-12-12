// Request and response bodies, one block per route in docs/tech-spec.md
// section 5. All routes sit under API_PREFIX and need the KEY_HEADER header.
import type {
  Clip, ClipStatus, Delivery, Device, DeviceRole, Platform, Prompt,
  PromptKind, PromptMessage, ScheduleSlot, Segment,
} from './types';

// GET /time
export interface TimeResponse { now: number }

// POST /devices  (create or update)
export interface DeviceUpsertRequest {
  id: string;
  platform: Platform;
  role: DeviceRole;
  name: string;
  pushToken?: string | null;
  clockOffsetMs: number;
}
export type DeviceResponse = Device;

// POST /devices/:id/join  (no body) -> DeviceResponse
// GET /devices -> Device[]
// PATCH /devices/:id
export interface DevicePatchRequest { name?: string; simDelayMs?: number }

// POST /prompts  (Fire)
export interface PromptCreateRequest {
  kind: PromptKind;
  label: string;
  leadSeconds?: number;
  expirySeconds?: number;
  /** Omit to target every enrolled attendee phone. */
  deviceIds?: string[];
}
export interface PromptDetail extends Prompt {
  deliveries: Delivery[];
  counts: PromptCounts;
}
export interface PromptCounts {
  sent: number;
  receivedBeforeShowAt: number;
  late: number;
  clips: number;
  kept: number;
  rejected: number;
}
// GET /prompts -> PromptDetail[]      GET /prompts/:id -> PromptDetail

// GET /prompts/active?deviceId=
export interface ActivePromptResponse {
  prompt: PromptMessage | null;
  /** True when this phone already uploaded a clip for it. */
  filmed: boolean;
}

// POST /prompts/:id/ack
export interface AckRequest { deviceId: string; type: 'received' | 'opened'; at: number }

// POST /clips  (multipart: these fields plus "file")
export interface ClipUploadFields {
  id: string;
  /** Empty for a clip filmed with Record now, outside any prompt. */
  promptId: string;
  deviceId: string;
  recordedAt: string;
  durationMs: string;
}
// GET /clips
export interface ClipListQuery {
  promptId?: string;
  from?: number;
  to?: number;
  status?: ClipStatus;
  late?: boolean;
  sort?: 'time' | 'brightness' | 'duration';
  q?: string;
}
// PATCH /clips/:id
export interface ClipPatchRequest { status: 'kept' | 'rejected' }
export type ClipResponse = Clip;

// POST /segments  (multipart: these fields plus "file")
export interface SegmentUploadFields {
  deviceId: string;
  seq: string;
  startedAt: string;
  durationMs: string;
}
// GET /segments -> Segment[]          GET /master/live.m3u8 -> HLS playlist

// GET /segments/sample -> SampleVideo, or 404 when the server has no sample stage video.
export interface SampleVideo { durationMs: number }
// POST /segments/sample -> Segment (201): the server's own sample video as master footage,
// filed under SAMPLE_DEVICE_ID. Each call adds one more segment.
export interface SampleSegmentRequest { startedAt: number }
export type SegmentResponse = Segment;

// POST /schedule/import
export interface ScheduleImportSlot {
  stage: string;
  artist: string;
  /** Clock time as printed, HH:MM, 24-hour. */
  startsAt: string;
  /** Empty for a start-only event. */
  endsAt: string;
  /** Calendar offsets from night. Omit for the legacy noon cutoff. */
  startDay?: number;
  endDay?: number;
  endGuessed: boolean;
}
export interface ScheduleImportRequest {
  /** YYYY-MM-DD */
  night: string;
  slots: ScheduleImportSlot[];
}
export interface ScheduleImportResponse {
  stored: number;
  rejected: { index: number; reason: string }[];
}
// GET /schedule?night= -> ScheduleSlot[]
export type ScheduleResponse = ScheduleSlot[];

// WebSocket /ws?role=phone&deviceId=...   or   /ws?role=panel
// (the key travels as the "key" query parameter, since browsers cannot set
// headers on a WebSocket)
export type ServerToPhone =
  | { type: 'schedule'; slots: ScheduleSlot[] }
  | { type: 'prompt'; prompt: PromptMessage }
  | { type: 'ping'; now: number };
export type PhoneToServer = { type: 'pong' };
export type ServerToPanel =
  | { type: 'device'; device: Device }
  | { type: 'delivery'; delivery: Delivery }
  | { type: 'prompt'; prompt: Prompt }
  | { type: 'clip'; clip: Clip }
  | { type: 'segment'; segment: Segment }
  | { type: 'schedule'; night: string };
