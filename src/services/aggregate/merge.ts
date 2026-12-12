import { NovelItem } from '@plugins/types';

export interface SourceList {
  pluginId: string;
  pluginName: string;
  novels: NovelItem[];
}

export interface SourceHit {
  pluginId: string;
  pluginName: string;
  novel: NovelItem;
  /** Position of the novel in that source's list; 0 is the top. */
  position: number;
}

export interface MergedNovel {
  key: string;
  name: string;
  cover?: string;
  sources: SourceHit[];
  bestPosition: number;
}

// Sites tag the same novel differently ("Title (WN)", "Title [MTL]", "Title - Novel"),
// so tags, punctuation, leading articles and accents are dropped before comparing.
export const normalizeTitle = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[[(【（「][^\])】）」]*[\])】）」]/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s(web novel|light novel|novel|wn|ln|mtl)$/, '')
    .replace(/^(the|a|an) /, '')
    .trim()
    .replace(/\s+/g, ' ');

/** The user's corrections to title matching. */
export interface MergeRules {
  /** Group key → the group key it was merged into. */
  aliases: Record<string, string>;
  /** hitId()s pulled out of their title group into a group of their own. */
  splits: ReadonlySet<string>;
}

export const NO_RULES: MergeRules = { aliases: {}, splits: new Set() };

export const hitId = (pluginId: string, path: string) => `${pluginId}::${path}`;

/** Which group a source's novel belongs to: its title, unless the user said otherwise. */
export const groupKey = (
  pluginId: string,
  novel: NovelItem,
  rules: MergeRules = NO_RULES,
) => {
  const id = hitId(pluginId, novel.path);
  let key = rules.splits.has(id)
    ? `split:${id}`
    : normalizeTitle(novel.name) || novel.path;
  // Follow merges; the cap guards against a cycle in saved rules.
  for (let i = 0; i < 8 && rules.aliases[key]; i++) {
    key = rules.aliases[key];
  }
  return key;
};

export function mergeSources(
  lists: SourceList[],
  rules: MergeRules = NO_RULES,
): MergedNovel[] {
  const merged = new Map<string, MergedNovel>();
  for (const list of lists) {
    const seen = new Set<string>();
    list.novels.forEach((novel, position) => {
      const key = groupKey(list.pluginId, novel, rules);
      // a source listing the same title twice counts once
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      const hit = {
        pluginId: list.pluginId,
        pluginName: list.pluginName,
        novel,
        position,
      };
      const entry = merged.get(key);
      if (!entry) {
        merged.set(key, {
          key,
          name: novel.name,
          cover: novel.cover,
          sources: [hit],
          bestPosition: position,
        });
        return;
      }
      entry.sources.push(hit);
      entry.cover ||= novel.cover;
      if (position < entry.bestPosition) {
        entry.bestPosition = position;
        entry.name = novel.name;
      }
    });
  }
  return [...merged.values()];
}

/**
 * Add a source's novels to groups that already exist, without creating new
 * ones: lncrawl mirrors the other sites, so it only says "also here".
 */
export function attachToExisting(
  merged: MergedNovel[],
  list: SourceList,
  rules: MergeRules = NO_RULES,
): MergedNovel[] {
  const byKey = new Map<string, NovelItem>();
  for (const novel of list.novels) {
    const key = groupKey(list.pluginId, novel, rules);
    if (!byKey.has(key)) byKey.set(key, novel);
  }
  if (!byKey.size) return merged;
  return merged.map(entry => {
    const novel = byKey.get(entry.key);
    if (!novel) return entry;
    const hit = {
      pluginId: list.pluginId,
      pluginName: list.pluginName,
      novel,
      position: Number.MAX_SAFE_INTEGER,
    };
    return { ...entry, sources: [...entry.sources, hit] };
  });
}

// Group keys are normalized titles, except split groups; rank those by title too.
const titleOf = (key: string, name: string) =>
  key.startsWith('split:') ? normalizeTitle(name) : key;

const matchTier = (key: string, query: string) => {
  if (!query) {
    return 3;
  }
  if (key === query) {
    return 0;
  }
  if (key.startsWith(query)) {
    return 1;
  }
  return query.split(' ').every(word => key.includes(word)) ? 2 : 3;
};

/** Best title match first; within a tier, novels carried by more sources first. */
export function rankSearch(novels: MergedNovel[], query: string) {
  const q = normalizeTitle(query);
  return [...novels].sort(
    (a, b) =>
      matchTier(titleOf(a.key, a.name), q) -
        matchTier(titleOf(b.key, b.name), q) ||
      b.sources.length - a.sources.length ||
      a.bestPosition - b.bestPosition,
  );
}

/**
 * Sites don't share a popularity scale, but a novel on several sites' popular
 * lists is popular across the board, so overlap ranks first, then list position.
 */
export function rankBrowse(novels: MergedNovel[]) {
  return [...novels].sort(
    (a, b) =>
      b.sources.length - a.sources.length || a.bestPosition - b.bestPosition,
  );
}

/** Runs `task` over `items` with at most `limit` in flight; stops starting new ones once `stopped()` is true. */
export async function runPool<T>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<void>,
  stopped: () => boolean = () => false,
) {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !stopped()) {
      const item = items[next++];
      await task(item).catch(() => undefined);
    }
  };
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker),
  );
}
