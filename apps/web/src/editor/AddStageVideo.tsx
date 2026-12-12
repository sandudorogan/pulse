// Upload a stage video from a file as master footage, placed at the time it started.
// Until the master app streams, this is how an editor gets a stage feed under the phone clips.
import { API_PREFIX, KEY_HEADER, type Clip, type Segment } from '@pulse/shared';
import { useRef, useState } from 'react';
import { control } from '../ui';

const DEVICE = 'web-stage-upload';
// Two minutes of concert footage (Mixkit free licence) shipped with the app, for a night with no camera.
const SAMPLE = '/sample-stage.mp4';

/** Local date and time to the second, as a datetime-local input takes it. */
function toLocalInput(ms: number): string {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 19);
}

/** The video's length in milliseconds, read by the browser. */
function lengthOf(file: File): Promise<number> {
  return new Promise((done, fail) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      Number.isFinite(v.duration) ? done(Math.round(v.duration * 1000)) : fail(new Error('Could not read the video length'));
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      fail(new Error('This browser cannot read that video'));
    };
    v.src = url;
  });
}

/** Where a new stage video most likely starts: just before the first clip no footage covers yet. */
function guessStart(clips: Clip[], segments: Segment[], lengthMs: number): number {
  const covered = (t: number) => segments.some((s) => t >= s.startedAt && t <= s.startedAt + s.durationMs);
  const bare = clips.filter((c) => !covered(c.recordedAt)).sort((a, b) => a.recordedAt - b.recordedAt)[0];
  if (bare) return bare.recordedAt - 10_000;
  return Date.now() - lengthMs;
}

export function AddStageVideo(props: { accessKey: string; clips: Clip[]; segments: Segment[]; onError: (message: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ file: File; lengthMs: number } | null>(null);
  const [start, setStart] = useState('');
  const [busy, setBusy] = useState(false);

  async function choose(file: File | undefined) {
    if (!file) return;
    try {
      const lengthMs = await lengthOf(file);
      setPicked({ file, lengthMs });
      setStart(toLocalInput(guessStart(props.clips, props.segments, lengthMs)));
    } catch (e) {
      props.onError((e as Error).message);
    }
  }

  async function pickSample() {
    setBusy(true);
    try {
      const res = await fetch(SAMPLE);
      if (!res.ok) throw new Error(`Sample video missing (${res.status})`);
      await choose(new File([await res.blob()], 'sample-stage.mp4', { type: 'video/mp4' }));
    } catch (e) {
      props.onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    if (!picked) return;
    const startedAt = new Date(start).getTime();
    if (!Number.isFinite(startedAt)) return props.onError('Pick when the video starts');
    setBusy(true);
    try {
      const headers = { [KEY_HEADER]: props.accessKey };
      const device = await fetch(`${API_PREFIX}/devices`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ id: DEVICE, platform: 'ios', role: 'master', name: 'Uploaded stage video', clockOffsetMs: 0 }),
      });
      if (!device.ok) throw new Error(device.status === 401 ? 'Wrong access key' : `Server answered ${device.status}`);
      const form = new FormData();
      // A new number per upload, so the server never takes it for one it already has.
      form.append('seq', String(Date.now()));
      form.append('deviceId', DEVICE);
      form.append('startedAt', String(startedAt));
      form.append('durationMs', String(picked.lengthMs));
      form.append('file', picked.file, picked.file.name);
      const res = await fetch(`${API_PREFIX}/segments`, { method: 'POST', headers, body: form });
      if (!res.ok) {
        const why = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(why?.error ?? `Server answered ${res.status}`);
      }
      setPicked(null);
      props.onError('');
    } catch (e) {
      props.onError(`Stage video not added: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const minutes = picked ? `${Math.floor(picked.lengthMs / 60_000)}:${String(Math.round((picked.lengthMs % 60_000) / 1000)).padStart(2, '0')}` : '';

  return (
    <>
      <button type="button" className="text-muted hover:text-ink" onClick={() => input.current?.click()} title="Upload a stage video as master footage">
        + Add stage video
      </button>
      <button
        type="button"
        disabled={busy}
        className="text-muted hover:text-ink disabled:opacity-50"
        onClick={() => void pickSample()}
        title="Use two minutes of sample concert footage as the stage feed"
      >
        + Sample
      </button>
      <input
        ref={input}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {picked && (
        <div
          role="dialog"
          aria-label="Add stage video"
          className="absolute inset-x-3 top-11 z-20 space-y-3 rounded-xl border border-line bg-surface-2 p-3 text-sm normal-case tracking-normal text-ink shadow-xl"
        >
          <p className="truncate">
            {picked.file.name} <span className="text-muted">· {minutes}</span>
          </p>
          <label className="flex flex-wrap items-center gap-2">
            <span className="text-muted">Started at</span>
            <input type="datetime-local" step={1} className={`${control} text-sm`} value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <p className="text-xs text-muted">Set to just before the first phone clip with no stage footage. Adjust to when the camera started.</p>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void upload()} className="rounded-full bg-accent px-4 py-1.5 font-bold text-base disabled:opacity-50">
              {busy ? 'Uploading…' : 'Add to master'}
            </button>
            <button type="button" disabled={busy} onClick={() => setPicked(null)} className="rounded-full border border-line px-4 py-1.5">
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}
