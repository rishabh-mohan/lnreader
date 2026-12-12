import { createContext, useContext, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button } from 'react-native-paper';

import { useTheme } from '@hooks/persisted';
import { getString } from '@i18n/translations';
import { hitId, MergedNovel, SourceHit } from '@services/aggregate/merge';
import { useMergeRules } from '@services/aggregate/mergeRules';
import { showToast } from '@utils/showToast';

type MergeControls = ReturnType<typeof useMergeList>;

/** Provided by a merged list (value from useMergeList) so its rows get the merge actions. */
export const MergeContext = createContext<MergeControls | null>(null);

/** Merge rules plus the "pick the novel to merge with" mode, for one list. */
export const useMergeList = () => {
  const mergeRules = useMergeRules();
  const [pending, setPending] = useState<MergedNovel | null>(null);
  const { rules, split, rejoin, merge, hasMerges, unmerge } = mergeRules;

  return {
    rules,
    pending,
    cancel: () => setPending(null),
    /** Returns true when the tap was used to finish a merge. */
    completeMerge: (target: MergedNovel) => {
      if (!pending) return false;
      if (pending.key !== target.key) {
        merge(pending.key, target.key);
        showToast(getString('merge.merged', { name: target.name }));
      }
      setPending(null);
      return true;
    },
    /** Long-press on a merged result. */
    openNovelMenu: (item: MergedNovel) =>
      Alert.alert(item.name, undefined, [
        ...(hasMerges(item.key)
          ? [
              {
                text: getString('merge.undo'),
                onPress: () => unmerge(item.key),
              },
            ]
          : []),
        { text: getString('merge.start'), onPress: () => setPending(item) },
        { text: getString('common.cancel'), style: 'cancel' as const },
      ]),
    /** Long-press on one source inside a merged result. */
    openSourceMenu: (item: MergedNovel, hit: SourceHit) => {
      const id = hitId(hit.pluginId, hit.novel.path);
      const isSplit = rules.splits.has(id);
      if (!isSplit && item.sources.length < 2) return;
      Alert.alert(`${hit.pluginName}: ${hit.novel.name}`, undefined, [
        isSplit
          ? { text: getString('merge.rejoin'), onPress: () => rejoin(id) }
          : { text: getString('merge.split'), onPress: () => split(id) },
        { text: getString('common.cancel'), style: 'cancel' },
      ]);
    },
  };
};

export const useMergeControls = () => useContext(MergeContext);

/** Shown at the bottom of a merged list while the user picks the second novel. */
export const MergeBanner = () => {
  const theme = useTheme();
  const controls = useMergeControls();
  if (!controls?.pending) return null;
  return (
    <View style={[styles.banner, { backgroundColor: theme.surfaceVariant }]}>
      <Text
        numberOfLines={2}
        style={[styles.bannerText, { color: theme.onSurfaceVariant }]}
      >
        {getString('merge.pick', { name: controls.pending.name })}
      </Text>
      <Button onPress={controls.cancel} textColor={theme.primary}>
        {getString('common.cancel')}
      </Button>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    alignItems: 'center',
    bottom: 0,
    flexDirection: 'row',
    left: 0,
    paddingHorizontal: 16,
    paddingVertical: 8,
    position: 'absolute',
    right: 0,
  },
  bannerText: { flex: 1, fontSize: 14 },
});
