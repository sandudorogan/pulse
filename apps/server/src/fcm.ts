// Android push over the FCM HTTP v1 API. Spec section 5, "Push to Android".
// Signs its own service-account token, so no firebase-admin dependency.
import { createSign } from 'node:crypto';
import type { PromptFcmData } from '@pulse/shared';

/** Resolves to "ok" or a short error code. Never rejects. */
export type PushSender = (token: string, data: PromptFcmData, ttlSeconds: number) => Promise<string>;

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri: string;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TIMEOUT_MS = 10_000;

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function createFcmSender(account: ServiceAccount, fetcher: Fetch = fetch): PushSender {
  let cached: { token: Promise<string>; until: number } | null = null;

  async function requestToken(): Promise<string> {
    const iat = Math.floor(Date.now() / 1000);
    const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
      iss: account.client_email, scope: SCOPE, aud: account.token_uri, iat, exp: iat + 3600,
    })}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url');
    const res = await fetcher(account.token_uri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`token request answered ${res.status}`);
    return ((await res.json()) as { access_token: string }).access_token;
  }

  function accessToken(): Promise<string> {
    if (!cached || Date.now() > cached.until) {
      // Kept as a promise so a batch of pushes shares one token request.
      const entry = { token: requestToken(), until: Date.now() + 55 * 60_000 };
      entry.token.catch(() => {
        if (cached === entry) cached = null;
      });
      cached = entry;
    }
    return cached.token;
  }

  return async (token, data, ttlSeconds) => {
    try {
      const res = await fetcher(
        `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${await accessToken()}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            message: { token, data, android: { priority: 'HIGH', ttl: `${ttlSeconds}s` } },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (res.ok) return 'ok';
      const body = (await res.json().catch(() => null)) as
        | { error?: { status?: string; details?: { errorCode?: string }[] } }
        | null;
      const code = body?.error?.details?.find((d) => d.errorCode)?.errorCode;
      return code ?? body?.error?.status ?? `HTTP ${res.status}`;
    } catch (error) {
      console.error('push failed:', error);
      return error instanceof Error ? error.message.slice(0, 200) : 'push failed';
    }
  };
}
