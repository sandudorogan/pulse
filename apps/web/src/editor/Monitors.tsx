// The two screens: the master camera (live playlist) and the clip under review.
import type { Clip, Segment } from '@pulse/shared';
import Hls from 'hls.js/light';
import { useEffect, useRef, type ReactNode } from 'react';
import { clock } from '../ui';
import { playlistPosition } from './time';

/** A jump asked for by the timeline or the grid. A new id repeats the same time. */
export interface Seek {
  time: number;
  id: number;
}

function Screen({ title, badge, children }: { title: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-2xl border border-line bg-panel">
      <figcaption className="flex items-center justify-between gap-3 px-3 py-2 text-xs font-semibold uppercase tracking-widest text-muted">
        {title}
        {badge}
      </figcaption>
      <div className="grid aspect-video place-items-center bg-black">{children}</div>
    </figure>
  );
}

export function MasterMonitor(props: {
  segments: Segment[];
  seek: Seek | null;
  now: number;
  onTime: (time: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const player = useRef<Hls | null>(null);
  const ready = props.segments.length > 0;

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
  }, [ready]);

  const position = props.seek ? playlistPosition(props.segments, props.seek.time) : null;
  useEffect(() => {
    if (position !== null && video.current) video.current.currentTime = position;
    // Only a new request seeks: later segments must not pull the player back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.seek?.id]);

  const last = props.segments.at(-1);
  const receiving = last !== undefined && props.now - (last.startedAt + last.durationMs) < 30_000;

  function goLive() {
    const at = player.current?.liveSyncPosition;
    if (video.current && at != null) video.current.currentTime = at;
    void video.current?.play().catch(() => {});
  }

  return (
    <Screen
      title="Master feed"
      badge={
        ready && (
          <button type="button" onClick={goLive} className={receiving ? 'text-danger' : 'text-muted'}>
            {receiving ? '● LIVE' : 'Go to end'}
          </button>
        )
      }
    >
      {ready ? (
        <video
          ref={video}
          className="h-full w-full"
          controls
          muted
          autoPlay
          playsInline
          onTimeUpdate={(e) => {
            const at = player.current?.playingDate?.getTime();
            if (at && !e.currentTarget.paused) props.onTime(at);
          }}
        />
      ) : (
        <p className="text-sm text-muted">No camera footage yet.</p>
      )}
    </Screen>
  );
}

export function ClipMonitor({ clip, seek }: { clip: Clip | null; seek: Seek | null }) {
  const video = useRef<HTMLVideoElement>(null);
  const offset = () => {
    if (!clip || !seek) return 0;
    const into = (seek.time - clip.recordedAt) / 1000;
    return into > 0 && into < clip.durationMs / 1000 ? into : 0;
  };
  useEffect(() => {
    if (video.current) video.current.currentTime = offset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek?.id]);

  return (
    <Screen
      title="Clip"
      badge={clip && <span className="normal-case tracking-normal">{clock(clip.recordedAt)}{clip.late ? ' · late' : ''}</span>}
    >
      {clip ? (
        <video
          key={clip.id}
          ref={video}
          className="h-full w-full"
          src={clip.fileUrl}
          controls
          playsInline
          onLoadedMetadata={(e) => {
            e.currentTarget.currentTime = offset();
          }}
        />
      ) : (
        <p className="text-sm text-muted">Pick a clip, or a moment on the timeline.</p>
      )}
    </Screen>
  );
}
