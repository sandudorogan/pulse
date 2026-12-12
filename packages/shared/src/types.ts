// Wire types. Every time is UTC milliseconds on the server clock unless the
// name ends in "Device" (then it is on that phone's clock).

export type Platform = 'android' | 'ios';
export type DeviceRole = 'attendee' | 'master';
export type PromptKind = 'key' | 'random';
export type Channel = 'ws' | 'fcm';
export type ClipStatus = 'uploaded' | 'kept' | 'rejected' | 'review';
export type RejectReason =
  | 'too_short'
  | 'too_dark'
  | 'dark'
  | 'blurry'
  | 'shaky'
  | 'covered_lens'
  | 'offensive'
  | 'other';

/** The prompt as it travels on REST and WebSocket. */
export interface PromptMessage {
  promptId: string;
  kind: PromptKind;
  label: string;
  showAt: number;
  expiresAt: number;
}

/** Added by the server for the Android push only. */
export interface PromptForDevice extends PromptMessage {
  showAtDevice: number;
  expiresAtDevice: number;
}

/** FCM data payload: the same fields, every value a string. */
export type PromptFcmData = { [K in keyof PromptForDevice]: string };

export interface Device {
  id: string;
  platform: Platform;
  role: DeviceRole;
  name: string;
  pushToken: string | null;
  joined: boolean;
  clockOffsetMs: number;
  simDelayMs: number;
  lastSeenAt: number | null;
  connected: boolean;
}

export interface Delivery {
  promptId: string;
  deviceId: string;
  channel: Channel;
  plannedSendAt: number;
  sentAt: number | null;
  pushResult: string | null;
  receivedAt: number | null;
  openedAt: number | null;
}

export interface Prompt extends PromptMessage {
  createdAt: number;
}

export interface Clip {
  id: string;
  /** Empty for a clip filmed with Record now, outside any prompt. */
  promptId: string;
  deviceId: string;
  recordedAt: number;
  durationMs: number;
  late: boolean;
  fileUrl: string;
  thumbUrl: string | null;
  status: ClipStatus;
  rejectReasons: RejectReason[];
  brightness: number | null;
  description: string | null;
  tags: string[];
  uploadedAt: number;
}

export interface Segment {
  id: string;
  deviceId: string;
  seq: number;
  startedAt: number;
  durationMs: number;
  fileUrl: string;
  thumbUrl: string | null;
}

export interface ScheduleSlot {
  id: string;
  /** Local date of the night, YYYY-MM-DD. */
  night: string;
  stage: string;
  artist: string;
  startsAt: number;
  endsAt: number;
  endGuessed: boolean;
  source: 'import' | 'manual';
}
