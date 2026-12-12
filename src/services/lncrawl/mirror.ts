import { getPlugin } from '@plugins/pluginManager';
import { LNCRAWL_PLUGIN_ID } from '@hooks/persisted/pluginSelectors';
import { showToast } from '@utils/showToast';
import { getString } from '@i18n/translations';
import { dbManager } from '@database/db';
import { novelSchema } from '@database/schema';
import { and, eq } from 'drizzle-orm';

/** Extra methods the lncrawl plugin exposes beyond the standard plugin API. */
export type LncrawlPluginExtras = {
  listLibraries?: () => Promise<{ id: string; name: string }[]>;
  saveToLibrary?: (novelPath: string) => Promise<unknown>;
  removeFromLibrary?: (novelPath: string) => Promise<unknown>;
  syncLibrary?: (novelPaths: string[]) => Promise<number>;
};

export const getLncrawlExtras = () =>
  getPlugin(LNCRAWL_PLUGIN_ID) as LncrawlPluginExtras | undefined;

/**
 * Mirror lncrawl novels just added to (or removed from) the LNReader library
 * into the user's "lnreader" library on the server. Fire-and-forget: a failure
 * only toasts, the local library change already happened.
 */
export const mirrorToLncrawl = (
  novels: readonly { pluginId: string; path: string }[],
  inLibrary = true,
) => {
  const extras = getLncrawlExtras();
  const sync = inLibrary ? extras?.saveToLibrary : extras?.removeFromLibrary;
  if (!sync) return;
  for (const novel of novels) {
    if (novel.pluginId !== LNCRAWL_PLUGIN_ID) continue;
    // One at a time, so adding several novels can't create "lnreader" twice.
    // Called on `extras`: the plugin's methods use `this`.
    queue = queue
      .then(() => sync.call(extras, novel.path))
      .catch((e: unknown) =>
        showToast(`lncrawl: ${e instanceof Error ? e.message : String(e)}`),
      );
  }
};

let queue: Promise<unknown> = Promise.resolve();
let backfilled = false;

/**
 * Once per app session: put lncrawl novels that were already in the LNReader
 * library (e.g. from before mirroring existed) into the "lnreader" library.
 */
export const backfillLncrawlLibrary = () => {
  const extras = getLncrawlExtras();
  if (backfilled || !extras?.syncLibrary) return;
  backfilled = true;
  const paths = dbManager
    .allSync(
      dbManager
        .select({ path: novelSchema.path })
        .from(novelSchema)
        .where(
          and(
            eq(novelSchema.pluginId, LNCRAWL_PLUGIN_ID),
            eq(novelSchema.inLibrary, true),
          ),
        ),
    )
    .map(row => row.path);
  queue = queue
    .then(() => extras.syncLibrary!.call(extras, paths))
    .then(added => {
      if (added) showToast(getString('lncrawl.backfilled', { count: added }));
    })
    .catch((e: unknown) => {
      backfilled = false; // try again next time the tab opens
      showToast(`lncrawl: ${e instanceof Error ? e.message : String(e)}`);
    });
};
