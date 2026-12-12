import { getMMKVObject, setMMKVObject } from '@utils/mmkv/mmkv';
import { THROTTLED_PREFIX } from '@services/network/challenge';

/** Consecutive failures per source, kept across sessions. A success clears it. */
export type SourceHealth = Record<
  string,
  { failures: number; lastFailedAt: number; error: string }
>;

export const SOURCE_HEALTH = 'SOURCE_HEALTH';
const SKIP_AFTER_FAILURES = 3;
/** A skipped source gets another try after this long. */
const SKIP_FOR_MS = 24 * 60 * 60 * 1000;

export const getSourceHealth = (): SourceHealth =>
  getMMKVObject<SourceHealth>(SOURCE_HEALTH) ?? {};

/** Record one search/browse result for a source: an error message, or none for success. */
export const recordSourceResult = (
  pluginId: string,
  error?: string,
  now = Date.now(),
) => {
  const health = getSourceHealth();
  if (error === undefined) {
    if (!health[pluginId]) return;
    delete health[pluginId];
  } else if (error.startsWith(THROTTLED_PREFIX)) {
    return; // we went too fast; the source isn't broken
  } else {
    health[pluginId] = {
      failures: (health[pluginId]?.failures ?? 0) + 1,
      lastFailedAt: now,
      error,
    };
  }
  setMMKVObject(SOURCE_HEALTH, health);
};

/** Forget a source's failures so it is tried again on the next search. */
export const forgetSourceFailures = (pluginId: string) =>
  recordSourceResult(pluginId);

export const isSkipped = (
  health: SourceHealth,
  pluginId: string,
  now = Date.now(),
) => {
  const entry = health[pluginId];
  return (
    !!entry &&
    entry.failures >= SKIP_AFTER_FAILURES &&
    now - entry.lastFailedAt < SKIP_FOR_MS
  );
};

/** Split plugins into those to query and those skipped as known-broken. */
export const partitionByHealth = <T extends { id: string }>(
  plugins: readonly T[],
  health: SourceHealth = getSourceHealth(),
  now = Date.now(),
) => {
  const active: T[] = [];
  const skipped: (T & { error: string })[] = [];
  for (const plugin of plugins) {
    if (isSkipped(health, plugin.id, now)) {
      skipped.push({ ...plugin, error: health[plugin.id].error });
    } else {
      active.push(plugin);
    }
  }
  return { active, skipped };
};
