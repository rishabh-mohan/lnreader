import { MMKVStorage } from '@utils/mmkv/mmkv';
import {
  SOURCE_HEALTH,
  forgetSourceFailures,
  getSourceHealth,
  partitionByHealth,
  recordSourceResult,
} from '../sourceHealth';

const HOUR = 60 * 60 * 1000;
const plugins = [{ id: 'a' }, { id: 'b' }];

describe('source health', () => {
  beforeEach(() => MMKVStorage.remove(SOURCE_HEALTH));

  it('skips a source after three failures in a row', () => {
    recordSourceResult('a', 'e1', 0);
    recordSourceResult('a', 'e2', 0);
    expect(partitionByHealth(plugins, getSourceHealth(), 0).skipped).toEqual(
      [],
    );
    recordSourceResult('a', 'Cloudflare', 0);
    expect(partitionByHealth(plugins, getSourceHealth(), HOUR)).toEqual({
      active: [{ id: 'b' }],
      skipped: [{ id: 'a', error: 'Cloudflare' }],
    });
  });

  it('a success clears the count', () => {
    recordSourceResult('a', 'e', 0);
    recordSourceResult('a', 'e', 0);
    recordSourceResult('a', undefined, 0);
    recordSourceResult('a', 'e', 0);
    expect(getSourceHealth().a.failures).toBe(1);
  });

  it('does not count being rate limited as a failure', () => {
    for (let i = 0; i < 3; i++) {
      recordSourceResult('a', 'Rate limited by a.test: try again in 30s', 0);
    }
    expect(getSourceHealth()).toEqual({});
  });

  it('tries a skipped source again after a day', () => {
    for (let i = 0; i < 3; i++) recordSourceResult('a', 'e', 0);
    expect(
      partitionByHealth(plugins, getSourceHealth(), 25 * HOUR).active,
    ).toEqual(plugins);
  });

  it('forgets on request', () => {
    for (let i = 0; i < 3; i++) recordSourceResult('a', 'e', 0);
    forgetSourceFailures('a');
    expect(getSourceHealth()).toEqual({});
  });
});
