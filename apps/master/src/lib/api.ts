import { API_PREFIX, KEY_HEADER } from '@pulse/shared';

export type Settings = {
  server: string;
  key: string;
  token: string;
  night: string;
  name: string;
};

export function endpoint({ server, key }: Settings, path: string) {
  return { url: server + API_PREFIX + path, headers: { [KEY_HEADER]: key } };
}

export async function request<T>(settings: Settings, path: string, body?: object): Promise<T> {
  const { url, headers } = endpoint(settings, path);
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Mac returned ${response.status} for ${path}`);
  return response.json();
}
