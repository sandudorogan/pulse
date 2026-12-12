// The two ffmpeg calls the upload routes need. ffmpeg must be on PATH.
async function ffmpeg(args: string[]): Promise<boolean> {
  try {
    const proc = Bun.spawn(['ffmpeg', '-v', 'error', '-y', ...args], { stdout: 'ignore', stderr: 'pipe' });
    if ((await proc.exited) === 0) return true;
    console.error('ffmpeg:', (await new Response(proc.stderr).text()).trim().slice(0, 500));
  } catch (error) {
    console.error('ffmpeg did not start:', error);
  }
  return false;
}

/** Rewraps into MPEG-TS for HLS, without re-encoding. */
export const toTransportStream = (input: string, output: string) =>
  ffmpeg(['-i', input, '-c', 'copy', '-f', 'mpegts', output]);

export const thumbnail = (input: string, output: string, atSeconds: number, width: number) =>
  ffmpeg(['-ss', atSeconds.toFixed(2), '-i', input, '-frames:v', '1', '-vf', `scale=${width}:-2`, output]);
