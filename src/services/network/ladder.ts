import {
  BlockedError,
  ChallengeError,
  ThrottledError,
  Verdict,
  diagnose,
  originOf,
  retryAfterMs,
} from './challenge';
import { MAX_WAIT, acquire, release, succeeded, throttled } from './pacing';
import { FetchInitLike, browserFetch, solveChallenge } from './browserTier';

/**
 * Every plugin request goes through here. The ladder (idea from
 * lncrawl/scraper) climbs only as far as the block in front of it requires:
 *
 * 1. direct: plain fetch(), paced per site.
 * 2. clearance: on a browser check, the hidden WebView passes it, then the
 *    same fetch() is retried with the cookie it earned.
 * 3. browser: if the site still rejects fetch(), the hidden WebView makes the
 *    request itself.
 *
 * What it cannot get past is thrown as a named error instead of handing the
 * plugin a challenge page to parse.
 */

/** Sites that needed tier 3 skip the two requests that are known to fail. */
const PREFER_BROWSER_FOR = 30 * 60_000;
const prefersBrowserUntil = new Map<string, number>();

const isOk = async (res: Response | null): Promise<Response | null> =>
  res && (await diagnose(res)).kind === 'ok' ? res : null;

const direct = async (origin: string, url: string, init?: FetchInitLike) => {
  for (let attempt = 0; ; attempt++) {
    await acquire(origin);
    let res: Response;
    try {
      res = await fetch(url, init as RequestInit);
    } finally {
      release(origin);
    }
    const verdict: Verdict = await diagnose(res);
    if (verdict.kind !== 'throttled') {
      if (verdict.kind === 'ok') {
        succeeded(origin);
      }
      return { res, verdict };
    }
    const wait = throttled(origin, retryAfterMs(res));
    if (attempt > 0 || wait > MAX_WAIT) {
      throw new ThrottledError(origin, wait);
    }
    // the next acquire() waits out the throttle, then tries once more
  }
};

export const ladderFetch = async (
  url: string,
  init?: FetchInitLike,
): Promise<Response> => {
  const origin = originOf(url);
  if (!origin) {
    return fetch(url, init as RequestInit);
  }

  if ((prefersBrowserUntil.get(origin) ?? 0) > Date.now()) {
    const res = await isOk(await browserFetch(url, init));
    if (res) {
      return res;
    }
    prefersBrowserUntil.delete(origin);
  }

  const first = await direct(origin, url, init);
  if (first.verdict.kind === 'ok') {
    return first.res;
  }
  if (first.verdict.kind === 'blocked') {
    throw new BlockedError(origin, first.verdict.code);
  }

  const isGet = !init?.method || init.method.toUpperCase() === 'GET';
  if (await solveChallenge(isGet ? url : origin + '/')) {
    const second = await direct(origin, url, init);
    if (second.verdict.kind === 'ok') {
      return second.res;
    }
    const res = await isOk(await browserFetch(url, init));
    if (res) {
      prefersBrowserUntil.set(origin, Date.now() + PREFER_BROWSER_FOR);
      return res;
    }
  }
  throw new ChallengeError(origin);
};

export const resetLadder = () => prefersBrowserUntil.clear();
