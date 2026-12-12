// Shared numbers. See docs/tech-spec.md section 4.
export const LEAD_SECONDS = 15;
export const LEAD_SECONDS_MIN = 5;
export const LEAD_SECONDS_MAX = 60;
export const EXPIRY_SECONDS = 600;
export const RECORD_MAX_SECONDS = 10;
export const RECORD_MIN_SECONDS = 2;
/** A clip started later than this after showAt is marked late. */
export const LATE_AFTER_SECONDS = 10;
export const VIDEO = { quality: '720p', codec: 'avc1', bitrate: 2_000_000 } as const;
export const SEGMENT_SECONDS = 6;
export const MAX_PROMPTS_PER_NIGHT = 3;
export const BATCH_SIZE = 4_000;
export const MIN_MINUTES_BETWEEN_PROMPTS = 30;

export const API_PREFIX = '/api';
export const WS_PATH = '/ws';
export const KEY_HEADER = 'x-pulse-key';
export const URL_SCHEME = 'pulse';
export const APP_ID = 'app.festivalpulse.demo';
export const MASTER_APP_ID = 'app.festivalpulse.demo.master';
/** The master device that stage videos added from the editor are filed under. */
export const SAMPLE_DEVICE_ID = 'web-stage-upload';
export const ANDROID_CHANNEL_ID = 'pulse_prompt';
export const LIVE_ACTIVITY_NAME = 'PulseCountdown';
