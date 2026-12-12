// The two screens: the master camera (live playlist) and the clip under review.
import { SEGMENT_SECONDS, type Clip, type Segment } from '@pulse/shared';
import Hls from 'hls.js/light';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { clock } from '../ui';
import { feedPosition, momentAt, playlistPosition } from './time';

/** A jump asked for by the timeline or the grid. A new id repeats the same time. */
export interface Seek {
  time: number;
  id: number;
}

/** Links the two monitors: on, the master feed follows the clip; off, each plays on its own.
 * Sits between them. Its arrows point both ways when on and are cut when off. */
export function SyncToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 md:pt-11">
      <button
        type="button"
        aria-pressed={on}
        aria-label="Sync master and clip"
        title={on ? 'Sync on: the master feed follows the clip (S)' : 'Sync off: each monitor plays on its own (S)'}
        className={`grid size-11 place-items-center rounded-full border ${on ? 'border-accent bg-accent text-base' : 'border-line bg-panel text-muted hover:border-ink hover:text-ink'}`}
        onClick={() => onChange(!on)}
      >
        {/* Sideways between the monitors; up and down when they stack on a phone. */}
        <svg viewBox="0 0 24 24" className="size-5 rotate-90 md:rotate-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M8 3 4 7l4 4" />
          <path d="m16 21 4-4-4-4" />
          {on ? (
            <>
              <path d="M4 7h16" />
              <path d="M20 17H4" />
            </>
          ) : (
            <>
              <path d="M4 7h5M15 7h5" />
              <path d="M20 17h-5M9 17H4" />
              <path d="M14 3 10 21" />
            </>
          )}
        </svg>
      </button>
      <span className={`text-xs font-semibold uppercase tracking-widest ${on ? 'text-accent' : 'text-muted'}`}>Sync</span>
    </div>
  );
}

/** Where the clip being played is, so the master feed can show the same moment. */
export interface Follow {
  time: number;
  playing: boolean;
}

// Closer than this the feed is left alone: seeking on every tick would stutter.
const DRIFT_SECONDS = 0.3;

/** How far ahead the feed downloads. hls.js would otherwise fill up to 60 MB, minutes of footage. */
const READ_AHEAD_SECONDS = 2 * SEGMENT_SECONDS;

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
  onLive: () => void;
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
  const last = props.segments.at(-1);
  const ready = !!last;
  const receiving = last && props.now - (last.startedAt + last.durationMs) < 3 * SEGMENT_SECONDS * 1000;
  const [gap, setGap] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const live = useRef(true);
  const start = useRef(-1);
  // The player follows a growing list. Footage placed earlier in the night changes the
  // list's middle, so the player loads it again.
  const [version, setVersion] = useState(0);
  const seen = useRef<Segment[]>([]);
  useEffect(() => {
    const before = seen.current;
    seen.current = props.segments;
    if (!last) return;
    const previous = before.at(-1);
    const reordered = before.some((s, i) => props.segments[i]?.id !== s.id);
    const resumed = previous && last.startedAt - (previous.startedAt + previous.durationMs) > SEGMENT_SECONDS * 1000;
    if (previous && !reordered && !(live.current && resumed)) {
      // A long stage upload can put the next scheduled HLS refresh minutes away.
      const hls = player.current;
      const level = hls?.loadLevelObj;
      if (previous.id !== last.id && hls && level) {
        hls.trigger(Hls.Events.LEVEL_LOADING, {
          url: level.uri, level: hls.loadLevel, levelInfo: level,
          id: 0, pathwayId: level.attrs['PATHWAY-ID'], deliveryDirectives: null,
        });
      }
      return;
    }

    // HLS normally starts several segments back, which can be before a camera outage.
    const time = live.current ? last.startedAt : momentAt(before, video.current?.currentTime ?? 0);
    start.current = time === null ? -1 : playlistPosition(props.segments, time) ?? -1;
    if (previous) setVersion((v) => v + 1);
  }, [props.segments]);

  useEffect(() => {
    if (!ready || !video.current) return;
    const hls = new Hls({
      startPosition: start.current,
      liveSyncDuration: SEGMENT_SECONDS,
      maxBufferLength: READ_AHEAD_SECONDS,
      maxMaxBufferLength: READ_AHEAD_SECONDS,
    });
    let retry: ReturnType<typeof setTimeout>;
    setWaiting(false);
    driven.current = start.current > 0;
    hls.on(Hls.Events.ERROR, (_, data) => {
      if (!data.fatal) return;
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
      else {
        clearTimeout(retry);
        retry = setTimeout(() => hls.loadSource('/api/master/live.m3u8'), 2000);
      }
    });
    hls.loadSource('/api/master/live.m3u8');
    hls.attachMedia(video.current);
    player.current = hls;
    return () => {
      clearTimeout(retry);
      player.current = null;
      hls.destroy();
    };
  }, [ready, version]);

  const position = props.seek ? feedPosition(props.segments, props.seek.time)?.seconds ?? null : null;
  useEffect(() => {
    if (!props.seek) return setGap(false);
    live.current = false;
    setGap(position === null);
    if (position === null) video.current?.pause();
    else moveTo(position);
    // A missing moment can become seekable when a queued upload arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.seek?.id, position]);

  const followAt = props.follow ? feedPosition(props.segments, props.follow.time) : null;
  const followPosition = followAt?.seconds ?? null;
  // In a short hole in the footage the feed waits on its last frame until the clip catches up.
  const held = !!followAt?.held;
  useEffect(() => {
    const feed = video.current;
    if (!feed || !props.follow) return;
    const at = followPosition;
    live.current = false;
    setGap(at === null);
    if (at === null) return feed.pause();
    // Paused or playing, the feed shows the clip's moment; scrubbing a paused clip moves it too.
    if (Math.abs(feed.currentTime - at) > DRIFT_SECONDS) moveTo(at);
    if (!props.follow.playing || held) feed.pause();
    else if (feed.paused) void feed.play().catch(() => {});
  }, [props.follow, followPosition, held, ready]);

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

  function goLive() {
    if (!last) return;
    props.onLive();
    live.current = true;
    setGap(false);
    const at = playlistPosition(props.segments, last.startedAt) ?? 0;
    moveTo(receiving ? at : at + Math.max(0, last.durationMs / 1000 - 3));
    void video.current?.play().catch(() => {});
  }

  return (
    <Screen
      title="Master feed"
      badge={
        <span className="flex items-center gap-4">
          {props.actions}
          {receiving && (
            <button type="button" onClick={goLive} className="text-danger" title="Back to the newest stage footage">
              ● LIVE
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
          autoPlay={!gap}
          playsInline
          onWaiting={() => setWaiting(true)}
          onSeeked={() => { driven.current = false; setWaiting(false); }}
          onPlaying={() => setWaiting(false)}
          onPause={(e) => {
            if (e.currentTarget.readyState > 0 && !e.currentTarget.ended) live.current = false;
          }}
          onTimeUpdate={(e) => {
            const at = player.current?.playingDate?.getTime();
            if (at && !gap && !e.currentTarget.paused) props.onTime(at);
          }}
          onSeeking={(e) => {
            if (driven.current) {
              driven.current = false;
              return;
            }
            live.current = false;
            setGap(false);
            const at = momentAt(props.segments, e.currentTarget.currentTime);
            if (at !== null) props.onScrub(at);
          }}
        />
      ) : (
        <p className="text-sm text-muted">Waiting for the stage camera.</p>
      )}
      {ready && (gap || (waiting && !receiving)) && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center bg-black text-sm text-muted">
          {gap ? 'No stage footage at this time.' : 'Waiting for the stage camera.'}
        </p>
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

/** Start this clip at this moment and play it: the master feed reached it. A new id repeats it. */
export interface Cue extends Seek {
  clipId: string;
}

export function ClipMonitor({ clip, author, seek, cue, scrub, sync, covered, sound, onPlayback }: {
  clip: Clip | null;
  /** Who filmed the clip. */
  author: string | null;
  /** True when the clip, not the feed, plays its sound. */
  sound: boolean;
  seek: Seek | null;
  cue: Cue | null;
  /** The feed was scrubbed to this moment: show it too, if this clip covers it. */
  scrub: Seek | null;
  sync: boolean;
  /** False when the camera has nothing for the moment this clip was filmed. */
  covered: boolean;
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
  // The moment asked for last, by a jump or by a cue: where the clip starts once it has loaded.
  const aim = useRef<number | null>(null);
  const offset = () => {
    const time = aim.current ?? seek?.time;
    if (!clip || time === undefined) return 0;
    const into = (time - clip.recordedAt) / 1000;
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
    if (!player || !clip || !cue || cue.clipId !== clip.id) return;
    aim.current = cue.time;
    moveTo(offset());
    void player.play().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue?.id, clip?.id]);
  useEffect(() => {
    const player = video.current;
    aim.current = seek?.time ?? null;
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
