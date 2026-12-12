import { useEffect, useState } from 'react';
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';

/** One frame from the middle of a local clip. */
export function useThumbnail(fileUri: string | undefined, durationMs: number) {
  const [frame, setFrame] = useState<VideoThumbnail>();

  useEffect(() => {
    if (!fileUri) return;
    const player = createVideoPlayer(null);
    let released = false;
    function release() {
      if (released) return;
      released = true;
      sub.remove();
      player.release();
    }
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') return release();
      if (status !== 'readyToPlay') return;
      player.generateThumbnailsAsync([durationMs / 2000], { maxWidth: 640 })
        .then(([image]) => setFrame(image))
        .catch(console.warn)
        .finally(release);
    });
    player.replaceAsync(fileUri).catch(release);
    return release;
  }, [fileUri, durationMs]);

  return frame;
}
