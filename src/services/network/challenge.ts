/**
 * Works out why a response is not the page that was asked for, instead of
 * trusting the status code (idea from lncrawl/scraper: a 200 can be a challenge,
 * and a 429 is a pacing problem, not a broken source).
 */
export type Verdict =
  | { kind: 'ok' }
  /** A browser check that a real browser (the WebView) can pass. */
  | { kind: 'challenge' }
  /** Refused outright (firewall rule, banned address): no solve will help. */
  | { kind: 'blocked'; code?: string }
  | { kind: 'throttled' };

export const originOf = (url: string) =>
  /^https?:\/\/[^/?#]+/i.exec(url)?.[0].toLowerCase();

const hostOf = (origin: string) => origin.replace(/^https?:\/\//, '');

export const THROTTLED_PREFIX = 'Rate limited';

export class ChallengeError extends Error {
  constructor(origin: string) {
    super(
      `Cloudflare check on ${hostOf(
        origin,
      )} needs you: open the site in WebView, then retry`,
    );
  }
}

export class BlockedError extends Error {
  constructor(origin: string, code?: string) {
    super(
      `${hostOf(origin)} refused this connection (Cloudflare${
        code ? ` error ${code}` : ''
      })`,
    );
  }
}

export class ThrottledError extends Error {
  constructor(origin: string, waitMs: number) {
    super(
      `${THROTTLED_PREFIX} by ${hostOf(origin)}: try again in ${Math.ceil(
        waitMs / 1000,
      )}s`,
    );
  }
}

export const classifyCloudflareBody = (body: string): Verdict => {
  if (/_cf_chl_opt|<title>Just a moment/i.test(body)) {
    return { kind: 'challenge' };
  }
  const code =
    /error code: (\d{4})/i.exec(body)?.[1] ??
    /cf-error-code[^>]*>\s*(\d{4})/i.exec(body)?.[1];
  if (code === '1015') {
    return { kind: 'throttled' };
  }
  if (code || /Sorry, you have been blocked/i.test(body)) {
    return { kind: 'blocked', code };
  }
  return { kind: 'ok' };
};

export const diagnose = async (res: Response): Promise<Verdict> => {
  // Cloudflare sets this on every challenge page, whatever the status.
  if (res.headers.get('cf-mitigated') === 'challenge') {
    return { kind: 'challenge' };
  }
  if (res.status === 429) {
    return { kind: 'throttled' };
  }
  if (
    (res.status === 403 || res.status === 503) &&
    /cloudflare/i.test(res.headers.get('server') ?? '')
  ) {
    try {
      return classifyCloudflareBody(await res.clone().text());
    } catch {
      return { kind: 'ok' };
    }
  }
  return { kind: 'ok' };
};

/** `Retry-After` as milliseconds from now: seconds or an HTTP date. */
export const retryAfterMs = (res: Response, now = Date.now()) => {
  const value = res.headers.get('retry-after');
  if (!value) {
    return undefined;
  }
  const seconds = Number(value);
  const ms = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(value) - now;
  return ms > 0 ? ms : undefined;
};
