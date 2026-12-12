import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  useBrowseSettings,
  useFilteredInstalledPlugins,
} from '@hooks/persisted';
import { getPlugin } from '@plugins/pluginManager';
import { withoutLncrawl } from '@hooks/persisted/pluginSelectors';
import {
  partitionByHealth,
  recordSourceResult,
} from '@services/aggregate/sourceHealth';
import { runPool, SourceList } from '@services/aggregate/merge';
import { FailedSource } from './FailedSources';

/**
 * Pages through every enabled source's popular (or latest) list, one page per
 * source per round, so the merged feed grows evenly instead of one site at a time.
 */
export const useCombinedBrowse = (latest: boolean) => {
  const installedPlugins = useFilteredInstalledPlugins();
  // Known-broken sources are skipped (read once per screen, not mid-browse).
  const { active: plugins, skipped } = useMemo(
    () => partitionByHealth(withoutLncrawl(installedPlugins)),
    [installedPlugins],
  );
  const { globalSearchConcurrency = 1 } = useBrowseSettings();
  const [lists, setLists] = useState<Record<string, SourceList>>({});
  const [failed, setFailed] = useState<FailedSource[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [rounds, setRounds] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const generation = useRef(0);
  const loading = useRef(false);
  const mounted = useRef(true);
  const pages = useRef<Record<string, number>>({});
  const finished = useRef(new Set<string>());

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const loadRound = useCallback(async () => {
    const targets = plugins.filter(item => !finished.current.has(item.id));
    if (loading.current || !targets.length) {
      return;
    }
    loading.current = true;
    setIsLoading(true);
    const gen = generation.current;
    const stale = () => !mounted.current || gen !== generation.current;
    // browsing is one request per source, so it can run a little wider than search
    await runPool(
      targets,
      Math.max(3, globalSearchConcurrency),
      async item => {
        const page = (pages.current[item.id] || 0) + 1;
        try {
          const plugin = getPlugin(item.id);
          if (!plugin) {
            throw new Error(`Unknown plugin: ${item.id}`);
          }
          const novels = await plugin.popularNovels(page, {
            showLatestNovels: latest,
            filters: plugin.filters,
          });
          if (stale()) {
            return;
          }
          recordSourceResult(item.id);
          pages.current[item.id] = page;
          if (!novels.length) {
            finished.current.add(item.id);
            return;
          }
          setLists(prev => ({
            ...prev,
            [item.id]: {
              pluginId: item.id,
              pluginName: item.name,
              novels: [...(prev[item.id]?.novels ?? []), ...novels],
            },
          }));
        } catch (error: unknown) {
          const message =
            error instanceof Error ? error.message : String(error);
          recordSourceResult(item.id, message);
          if (stale()) {
            return;
          }
          finished.current.add(item.id);
          setFailed(prev => [
            ...prev,
            { id: item.id, name: item.name, site: item.site, error: message },
          ]);
        }
      },
      stale,
    );
    if (!stale()) {
      loading.current = false;
      setIsLoading(false);
      setRounds(count => count + 1);
      setHasMore(finished.current.size < plugins.length);
    }
  }, [globalSearchConcurrency, latest, plugins]);

  const reset = useCallback(() => {
    generation.current++;
    loading.current = false;
    pages.current = {};
    finished.current = new Set();
    setLists({});
    setFailed([]);
    setRounds(0);
    setHasMore(true);
  }, []);

  useEffect(() => {
    reset();
    loadRound();
  }, [reset, loadRound]);

  return {
    skipped,
    lists,
    failed,
    isLoading,
    rounds,
    hasMore,
    sourceCount: plugins.length,
    loadMore: loadRound,
    refresh: () => {
      reset();
      loadRound();
    },
  };
};
