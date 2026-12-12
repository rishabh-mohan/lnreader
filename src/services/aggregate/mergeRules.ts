import { useMemo } from 'react';
import { useMMKVObject } from 'react-native-mmkv';
import { MergeRules } from './merge';

const MERGE_RULES = 'MERGE_RULES';

type StoredRules = { aliases?: Record<string, string>; splits?: string[] };

/** The user's merge/split choices, kept in MMKV (and so in backups). */
export const useMergeRules = () => {
  const [stored, setStored] = useMMKVObject<StoredRules>(MERGE_RULES);
  const aliases = useMemo(() => stored?.aliases ?? {}, [stored]);
  const splits = useMemo(() => stored?.splits ?? [], [stored]);
  const rules: MergeRules = useMemo(
    () => ({ aliases, splits: new Set(splits) }),
    [aliases, splits],
  );

  return {
    rules,
    /** Keep this source's novel out of its title group. */
    split: (hitId: string) =>
      setStored({
        aliases,
        splits: [...splits.filter(s => s !== hitId), hitId],
      }),
    rejoin: (hitId: string) =>
      setStored({ aliases, splits: splits.filter(s => s !== hitId) }),
    /** Show group `fromKey` as part of group `intoKey`. */
    merge: (fromKey: string, intoKey: string) => {
      if (fromKey !== intoKey) {
        setStored({ aliases: { ...aliases, [fromKey]: intoKey }, splits });
      }
    },
    hasMerges: (key: string) => Object.values(aliases).includes(key),
    /** Undo every merge into `key`. */
    unmerge: (key: string) =>
      setStored({
        aliases: Object.fromEntries(
          Object.entries(aliases).filter(([, into]) => into !== key),
        ),
        splits,
      }),
  };
};
