import { API_PREFIX, KEY_HEADER, WS_PATH, type ServerToPanel } from '@pulse/shared';

export async function request<T>(
  key: string,
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<T> {
  const res = await fetch(API_PREFIX + path, {
    method,
    headers: {
      [KEY_HEADER]: key,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('Wrong access key');
  if (!res.ok) throw new Error(`Server answered ${res.status}`);
  return (await res.json()) as T;
}

/** A panel socket that reconnects every 2 s. Returns a function that closes it. */
export function panelSocket(
  key: string,
  onOpen: () => void,
  onClose: () => void,
  onEvent: (event: ServerToPanel) => void,
): () => void {
  let socket: WebSocket;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const connect = () => {
    const url = new URL(WS_PATH, location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = new URLSearchParams({ role: 'panel', key }).toString();
    socket = new WebSocket(url);
    socket.onopen = onOpen;
    socket.onmessage = (e) => onEvent(JSON.parse(String(e.data)) as ServerToPanel);
    socket.onclose = () => {
      if (stopped) return;
      onClose();
      timer = setTimeout(connect, 2000);
    };
  };
  connect();

  return () => {
    stopped = true;
    clearTimeout(timer);
    socket.close();
  };
}
