import { Storage } from '@plugins/helpers/storage';
import { LNCRAWL_PLUGIN_ID } from '@hooks/persisted/pluginSelectors';

const storage = new Storage(LNCRAWL_PLUGIN_ID);
const LNCRAWL_STATIC = /\/static\/novels\/[^?]+\?(?:.*&)?token=/;

/**
 * lncrawl serves covers and chapter images only with `?token=<login token>`.
 * The token saved inside a stored cover URL expires, so swap in the plugin's
 * current one. `cacheKey` drops the token so the image cache survives a new login.
 */
export const freshLncrawlImage = (
  uri: string | undefined,
): { uri: string | undefined; cacheKey?: string } => {
  if (!uri || !LNCRAWL_STATIC.test(uri)) return { uri };
  const token: unknown = storage.get('token');
  return {
    uri:
      typeof token === 'string'
        ? uri.replace(/([?&]token=)[^&]*/, `$1${encodeURIComponent(token)}`)
        : uri,
    cacheKey: uri.replace(/[?&]token=[^&]*/, ''),
  };
};
