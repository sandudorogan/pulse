// The two screens: the master camera (live playlist) and the clip under review.
import type { Clip, Segment } from '@pulse/shared';
import Hls from 'hls.js/light';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { clock } from '../ui';
import { momentAt, playlistPosition } from './time';

/** A jump asked for by the timeline or the grid. A new id repeats the same time. */
export interface Seek {
  time: number;
  id: number;
}

/** Where the clip being played is, so the master feed can show the same moment. */
export interface Follow {
  time: number;
  playing: boolean;
}

// Closer than this the feed is left alone: seeking on every tick would stutter.
const DRIFT_SECONDS = 0.3;

function Screen({ title, badge, note, children }: { title: string; badge?: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <figure className="relative min-w-0 overflow-hidden rounded-2xl border border-line bg-panel">
      {/* One fixed height, so both monitors' bars and pictures line up whatever their buttons. */}
      <figcaption className="flex h-11 items-center justify-between gap-3 px-3 text-xs font-semibold uppercase tracking-widest text-muted">
        <span className="min-w-0 truncate">{title}</span>
        <span className="flex shrink-0 items-center gap-3 whitespace-nowrap">{badge}</span>
      </figcaption>
      {/* Fixed 16:9 frame: a vertical phone clip fits inside it instead of setting the height. */}
      <div className="relative grid aspect-video place-items-center overflow-hidden bg-black">{children}</div>
      {note && <p className="px-3 py-2 text-sm text-muted">{note}</p>}
    </figure>
  );
}

export function MasterMonitor(props: {
  segments: Segment[];
  seek: Seek | null;
  follow: Follow | null;
  now: number;
  onTime: (time: number) => void;
  /** True when the feed, not the clip, plays its sound. */
  sound: boolean;
  /** The person dragged the feed's own progress bar to this moment. */
  onScrub: (time: number) => void;
  /** Extra controls in the title bar, such as adding a stage video. */
  actions?: ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const player = useRef<Hls | null>(null);
  // Set before a seek this code makes, so only a person's seeks are passed on.
  const driven = useRef(false);
  const moveTo = (seconds: number) => {
    if (!video.current) return;
    driven.current = true;
    video.current.currentTime = seconds;
  };
  const ready = props.segments.length > 0;
  // The player follows a growing list. Footage placed earlier in the night changes the
  // list's middle, so the player loads it again.
  const [version, setVersion] = useState(0);
  const seen = useRef<string[]>([]);
  useEffect(() => {
    const ids = props.segments.map((s) => s.id);
    const before = seen.current;
    seen.current = ids;
    if (before.length && before.some((id, i) => ids[i] !== id)) setVersion((v) => v + 1);
  }, [props.segments]);

  useEffect(() => {
    if (!ready || !video.current) return;
    const hls = new Hls();
    hls.on(Hls.Events.ERROR, (_, data) => {
      if (!data.fatal) return;
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
      else setTimeout(() => hls.startLoad(), 2000);
    });
    hls.loadSource('/api/master/live.m3u8');
    hls.attachMedia(video.current);
    player.current = hls;
    return () => {
      player.current = null;
      hls.destroy();
    };
  }, [ready, version]);

  const position = props.seek ? playlistPosition(props.segments, props.seek.time) : null;
  useEffect(() => {
    if (position !== null) moveTo(position);
    // Only a new request seeks: later segments must not pull the player back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.seek?.id]);

  useEffect(() => {
    const feed = video.current;
    if (!feed || !props.follow) return;
    const at = playlistPosition(props.segments, props.follow.time);
    // No footage for that moment: hold still rather than show another one.
    if (at === null) return feed.pause();
    // Paused or playing, the feed shows the clip's moment; scrubbing a paused clip moves it too.
    if (Math.abs(feed.currentTime - at) > DRIFT_SECONDS) moveTo(at);
    if (!props.follow.playing) feed.pause();
    else if (feed.paused) void feed.play().catch(() => {});
    // Segments arriving must not move the feed, only the clip does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.follow]);

  // The feed autoplays, which browsers allow only muted. Its sound comes on with the first
  // click or key press on the page, or at once if there has been one.
  useEffect(() => {
    const feed = video.current;
    if (!feed) return;
    const apply = () => {
      feed.muted = !props.sound;
    };
    if (!props.sound || navigator.userActivation?.hasBeenActive !== false) return apply();
    addEventListener('pointerdown', apply, { once: true });
    addEventListener('keydown', apply, { once: true });
    return () => {
      removeEventListener('pointerdown', apply);
      removeEventListener('keydown', apply);
    };
  }, [props.sound, ready, version]);

  const last = props.segments.at(-1);
  const receiving = last !== undefined && props.now - (last.startedAt + last.durationMs) < 30_000;

  function goLive() {
    const feed = video.current;
    // Live: the player's safe distance behind the newest segment. Otherwise the last few seconds.
    const at = receiving ? player.current?.liveSyncPosition : feed && Number.isFinite(feed.duration) ? feed.duration - 3 : null;
    if (feed && at != null) feed.currentTime = Math.max(0, at);
    void video.current?.play().catch(() => {});
  }

  return (
    <Screen
      title="Master feed"
      badge={
        <span className="flex items-center gap-4">
          {props.actions}
          {ready && (
            <button type="button" onClick={goLive} className={receiving ? 'text-danger' : 'text-muted'}>
              {receiving ? '● LIVE' : 'Go to end'}
            </button>
          )}
        </span>
      }
    >
      {ready ? (
        <video
          ref={video}
          id="master-player"
          className="absolute inset-0 size-full object-contain"
          controls
          muted
          autoPlay
          playsInline
          onTimeUpdate={(e) => {
            const at = player.current?.playingDate?.getTime();
            if (at && !e.currentTarget.paused) props.onTime(at);
          }}
          onSeeking={(e) => {
            if (driven.current) {
              driven.current = false;
              return;
            }
            const at = momentAt(props.segments, e.currentTarget.currentTime);
            if (at !== null) props.onScrub(at);
          }}
        />
      ) : (
        <p className="text-sm text-muted">No stage footage yet. Use Add stage video above.</p>
      )}
    </Screen>
  );
}

/** What the automatic check found. Only the model's words are labelled as AI. */
function checkNote(clip: Clip | null): string | null {
  if (!clip) return null;
  const reasons = clip.rejectReasons.map((r) => r.replace('_', ' ')).join(', ');
  if (clip.description !== null) {
    return ['AI check', reasons, clip.description, clip.tags.join(', ')].filter(Boolean).join(' · ');
  }
  return reasons ? `Automatic check · ${reasons}` : null;
}

export function ClipMonitor({ clip, author, seek, scrub, sync, covered, sound, onSync, onPlayback }: {
  clip: Clip | null;
  /** Who filmed the clip. */
  author: string | null;
  /** True when the clip, not the feed, plays its sound. */
  sound: boolean;
  seek: Seek | null;
  /** The feed was scrubbed to this moment: show it too, if this clip covers it. */
  scrub: Seek | null;
  sync: boolean;
  /** False when the camera has nothing for the moment this clip was filmed. */
  covered: boolean;
  onSync: (on: boolean) => void;
  onPlayback: (follow: Follow) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const report = (playing: boolean) => {
    if (clip && video.current) onPlayback({ time: clip.recordedAt + video.current.currentTime * 1000, playing });
  };
  // Turning sync on while a clip plays lines the feed up at once.
  useEffect(() => {
    if (sync && video.current && !video.current.paused) report(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync]);
  const offset = () => {
    if (!clip || !seek) return 0;
    const into = (seek.time - clip.recordedAt) / 1000;
    return into > 0 && into < clip.durationMs / 1000 ? into : 0;
  };
  // Set when the clip is stopped by a jump elsewhere, so the feed keeps playing there.
  const quietPause = useRef(false);
  // Set before a seek this code makes, so it is not reported back to the feed.
  const driven = useRef(false);
  const moveTo = (seconds: number) => {
    if (!video.current) return;
    driven.current = true;
    video.current.currentTime = seconds;
  };
  useEffect(() => {
    const player = video.current;
    if (!player || !clip || !scrub) return;
    const into = (scrub.time - clip.recordedAt) / 1000;
    if (into >= 0 && into <= clip.durationMs / 1000) {
      if (Math.abs(player.currentTime - into) > 0.1) moveTo(into);
    } else if (!player.paused) {
      // The feed went where this clip has nothing: stop it without stopping the feed.
      quietPause.current = true;
      player.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrub?.id]);
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    const into = clip && seek ? seek.time - clip.recordedAt : 0;
    if (clip && !player.paused && (into < 0 || into > clip.durationMs)) {
      quietPause.current = true;
      player.pause();
    }
    moveTo(offset());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek?.id]);

  return (
    <Screen
      title="Clip"
      note={[checkNote(clip), clip && sync && !covered ? 'No camera footage for this moment' : null].filter(Boolean).join(' · ')}
      badge={
        <span className="flex items-center gap-3">
          {clip && <span className="normal-case tracking-normal">{author && <span className="font-bold text-ink">{author} · </span>}{clock(clip.recordedAt)}{clip.late ? ' · late' : ''}</span>}
          {clip && (
            <a href={clip.fileUrl} download={`pulse-${clip.id}.mp4`} className="normal-case tracking-normal text-ink hover:text-accent">
              Download
            </a>
          )}
          <button
            type="button"
            aria-pressed={sync}
            title="Play the master feed along with the clip"
            className={`rounded-full border px-3 py-0.5 uppercase ${sync ? 'border-accent bg-accent text-base' : 'border-line'}`}
            onClick={() => onSync(!sync)}
          >
            Sync
          </button>
        </span>
      }
    >
      {clip ? (
        <video
          key={clip.id}
          ref={video}
          id="clip-player"
          className="absolute inset-0 size-full object-contain"
          src={clip.fileUrl}
          muted={!sound}
          controls
          playsInline
          onPlay={() => report(true)}
          onPause={(e) => {
            if (quietPause.current) quietPause.current = false;
            // A clip that runs out also pauses; the feed carries on past it.
            else if (!e.currentTarget.ended) report(false);
          }}
          onSeeking={(e) => {
            if (driven.current) driven.current = false;
            // Dragging the clip's bar moves the feed, paused or playing.
            else report(!e.currentTarget.paused);
          }}
          onTimeUpdate={(e) => !e.currentTarget.paused && report(true)}
          onLoadedMetadata={() => moveTo(offset())}
        />
      ) : (
        <p className="text-sm text-muted">Pick a clip, or a moment on the timeline.</p>
      )}
    </Screen>
  );
}
