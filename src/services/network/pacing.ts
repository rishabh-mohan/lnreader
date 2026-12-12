import { ThrottledError } from './challenge';

/**
 * Per-site pacing (idea from lncrawl/scraper): cap parallel requests to one
 * site, and when the site says "too many requests" slow down for that site
 * rather than hammering it. The gap is learned from throttles and eased back
 * slowly after successes, so one fast answer doesn't trigger the next throttle.
 */
const MAX_ACTIVE = 4;
const FIRST_GAP = 1000;
const MAX_GAP = 15_000;
/** Longer waits than this fail at once with a clear message instead of hanging. */
export const MAX_WAIT = 20_000;
const EASE_AFTER = 5;
const EASE_FACTOR = 0.7;

interface Pace {
  active: number;
  waiters: (() => void)[];
  /** Learned spacing between requests; 0 until the site throttles us. */
  gap: number;
  nextAt: number;
  streak: number;
}

const paces = new Map<string, Pace>();

const paceOf = (origin: string) => {
  let pace = paces.get(origin);
  if (!pace) {
    pace = { active: 0, waiters: [], gap: 0, nextAt: 0, streak: 0 };
    paces.set(origin, pace);
  }
  return pace;
};

const jitter = (ms: number) => ms * (0.75 + Math.random() * 0.5);

export const release = (origin: string) => {
  const pace = paceOf(origin);
  const next = pace.waiters.shift();
  if (next) {
    next(); // the slot passes straight to the next request
  } else {
    pace.active--;
  }
};

/** Wait for a free slot and for the site's current spacing. */
export const acquire = async (origin: string) => {
  const pace = paceOf(origin);
  if (pace.active >= MAX_ACTIVE) {
    await new Promise<void>(resolve => pace.waiters.push(resolve));
  } else {
    pace.active++;
  }
  const now = Date.now();
  const at = Math.max(now, pace.nextAt);
  if (at - now > MAX_WAIT) {
    release(origin);
    throw new ThrottledError(origin, at - now);
  }
  pace.nextAt = at + jitter(pace.gap);
  if (at > now) {
    await new Promise(resolve => setTimeout(resolve, at - now));
  }
};

/** The site throttled us: widen the gap. Returns how long to stay away. */
export const throttled = (origin: string, retryAfter?: number) => {
  const pace = paceOf(origin);
  pace.gap = Math.min(MAX_GAP, Math.max(FIRST_GAP, pace.gap * 2));
  pace.streak = 0;
  const wait = Math.max(retryAfter ?? 0, jitter(pace.gap));
  pace.nextAt = Math.max(pace.nextAt, Date.now() + wait);
  return wait;
};

export const succeeded = (origin: string) => {
  const pace = paceOf(origin);
  if (pace.gap && ++pace.streak >= EASE_AFTER) {
    pace.streak = 0;
    pace.gap =
      pace.gap * EASE_FACTOR < FIRST_GAP / 4 ? 0 : pace.gap * EASE_FACTOR;
  }
};

export const resetPacing = () => paces.clear();
