// The ffmpeg calls for uploads and the clip check. ffmpeg and ffprobe must be on PATH.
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

/** Rewraps into MPEG-TS for HLS, without re-encoding. `index` lists the file's byte ranges of
 * about `seconds` each, cut at keyframes, so a player can fetch a long recording piece by piece. */
export const toTransportStream = (input: string, output: string, index: string, seconds: number) =>
  ffmpeg([
    '-i', input, '-c', 'copy', '-f', 'hls', '-hls_time', String(seconds), '-hls_playlist_type', 'vod',
    '-hls_flags', 'single_file', '-hls_segment_filename', output, index,
  ]);

export const thumbnail = (input: string, output: string, atSeconds: number, width: number) =>
  ffmpeg(['-ss', atSeconds.toFixed(2), '-i', input, '-frames:v', '1', '-vf', `scale=${width}:-2`, output]);

async function output(command: string[]) {
  const proc = Bun.spawn(command, { stdout: 'pipe', stderr: 'pipe' });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited,
  ]);
  return { stdout, stderr, code };
}

/** Length and whether there is a picture at all. An unreadable file has neither. */
export async function probe(input: string): Promise<{ hasVideo: boolean; seconds: number }> {
  const { stdout, code } = await output([
    'ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', input,
  ]);
  if (code !== 0) return { hasVideo: false, seconds: 0 };
  const info = JSON.parse(stdout) as { streams?: { codec_type?: string }[]; format?: { duration?: string } };
  return {
    hasVideo: info.streams?.some((s) => s.codec_type === 'video') ?? false,
    seconds: Number(info.format?.duration) || 0,
  };
}

/** How long the picture is black, and its average brightness from 0 to 255. */
export async function blackAndBrightness(input: string): Promise<{ blackSeconds: number; brightness: number }> {
  const { stdout, stderr, code } = await output([
    'ffmpeg', '-v', 'info', '-nostats', '-i', input, '-an',
    // 10-bit phone video would otherwise report brightness on a 0 to 1023 scale.
    '-vf', 'format=yuv420p,blackdetect=d=0.1:pix_th=0.10,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-',
    '-f', 'null', '-',
  ]);
  const levels = [...stdout.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
  if (code !== 0 || !levels.length) throw new Error('ffmpeg could not analyse the clip');
  return {
    blackSeconds: [...stderr.matchAll(/black_duration:\s*([\d.]+)/g)].reduce((sum, m) => sum + Number(m[1]), 0),
    brightness: levels.reduce((sum, level) => sum + level, 0) / levels.length,
  };
}
