// The clip_check job: decides which uploads an editor should bother with. Spec section 5.
// Jobs live in the database, so a restart picks up where it stopped.
import { rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { RECORD_MIN_SECONDS, type ClipStatus, type RejectReason } from '@pulse/shared';
import type { Job, Store } from './db';
import { blackAndBrightness, probe, thumbnail } from './ffmpeg';
import type { Hub } from './hub';
import type { Vision } from './vision';

const AT_ONCE = 2;
const ATTEMPTS = 3;
const MOSTLY_BLACK = 0.8;
// A take the phone timed at exactly two seconds can be a frame or two short in the file.
const LENGTH_SLACK = 0.1;
const FRAMES_AT = [0.1, 0.5, 0.9];

interface Outcome {
  status: ClipStatus;
  reasons?: RejectReason[];
  description?: string;
  tags?: string[];
}

export interface ClipCheckOptions {
  store: Store;
  hub: Hub;
  dataDir: string;
  /** Null runs the ffmpeg checks only and leaves the rest to a person. */
  vision: Vision | null;
  retryDelayMs?: number;
}

export function createClipChecker({ store, hub, dataDir, vision, retryDelayMs = 5000 }: ClipCheckOptions) {
  const running = new Set<Promise<void>>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const stopping = new AbortController();

  function pump(): void {
    while (!stopping.signal.aborted && running.size < AT_ONCE) {
      const job = store.takeJob();
      if (!job) return;
      const run = attempt(job).finally(() => {
        running.delete(run);
        pump();
      });
      running.add(run);
    }
  }

  async function attempt(job: Job): Promise<void> {
    try {
      const outcome = await check(job.clipId);
      if (stopping.signal.aborted) return;
      if (outcome) finish(job.clipId, outcome);
      store.endJob(job.id, 'done', null);
    } catch (error) {
      // Left as "running", so the next start takes it again.
      if (stopping.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`clip check ${job.clipId}, attempt ${job.attempts}:`, message);
      if (job.attempts >= ATTEMPTS) {
        finish(job.clipId, { status: 'review' });
        store.endJob(job.id, 'failed', message);
        return;
      }
      store.endJob(job.id, 'waiting', message);
      const timer = setTimeout(() => {
        timers.delete(timer);
        store.queueJob(job.id);
        pump();
      }, retryDelayMs * job.attempts);
      timers.add(timer);
    }
  }

  async function check(clipId: string): Promise<Outcome | null> {
    const clip = store.getClip(clipId);
    if (!clip) return null;
    const path = join(dataDir, 'clips', basename(clip.fileUrl));

    const info = await probe(path);
    if (!info.hasVideo || info.seconds < RECORD_MIN_SECONDS - LENGTH_SLACK) {
      return { status: 'rejected', reasons: ['too_short'] };
    }
    const picture = await blackAndBrightness(path);
    store.setClipBrightness(clipId, picture.brightness);
    if (picture.blackSeconds / info.seconds > MOSTLY_BLACK) {
      return { status: 'rejected', reasons: ['too_dark'] };
    }
    if (!vision) return { status: 'review' };

    const answer = await vision(await frames(path, clipId, info.seconds), stopping.signal);
    if (answer === 'refused') return { status: 'review' };
    const { description, tags } = answer;
    if (answer.usable && !answer.offensive) return { status: 'kept', description, tags };
    const reasons = new Set<RejectReason>(answer.reasons);
    if (answer.offensive) reasons.add('offensive');
    if (!reasons.size) reasons.add('other');
    return { status: 'rejected', reasons: [...reasons], description, tags };
  }

  async function frames(path: string, clipId: string, seconds: number): Promise<Uint8Array[]> {
    const pictures: Uint8Array[] = [];
    for (const [index, at] of FRAMES_AT.entries()) {
      const file = join(dataDir, 'raw', `${clipId}-frame${index}.jpg`);
      if (await thumbnail(path, file, seconds * at, 512)) {
        pictures.push(await Bun.file(file).bytes());
      }
      await rm(file, { force: true });
    }
    if (!pictures.length) throw new Error('no frame could be read');
    return pictures;
  }

  function finish(clipId: string, outcome: Outcome): void {
    store.setClipCheck(clipId, outcome);
    const clip = store.getClip(clipId);
    if (clip) hub.toPanels({ type: 'clip', clip });
  }

  return {
    /** Picks up jobs from before a restart, and clips stored before they were checked. */
    start(): void {
      store.resumeJobs();
      pump();
    },
    add(clipId: string): void {
      store.addJob(clipId);
      pump();
    },
    async stop(): Promise<void> {
      stopping.abort();
      for (const timer of timers) clearTimeout(timer);
      await Promise.allSettled(running);
    },
  };
}

export type ClipChecker = ReturnType<typeof createClipChecker>;
