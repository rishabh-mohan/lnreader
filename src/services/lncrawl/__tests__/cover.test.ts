import { Storage } from '@plugins/helpers/storage';
import { freshLncrawlImage } from '../cover';

const store = new Storage('lncrawl');

describe('freshLncrawlImage', () => {
  const old = 'https://h.dev/static/novels/n1/cover.jpg?token=OLD';

  afterEach(() => store.delete('token'));

  it('swaps in the current token and keys the cache without it', () => {
    store.set('token', 'NEW');
    expect(freshLncrawlImage(old)).toEqual({
      uri: 'https://h.dev/static/novels/n1/cover.jpg?token=NEW',
      cacheKey: 'https://h.dev/static/novels/n1/cover.jpg',
    });
  });

  it('keeps the stored token when not logged in yet', () => {
    expect(freshLncrawlImage(old).uri).toBe(old);
  });

  it('leaves other covers alone', () => {
    store.set('token', 'NEW');
    expect(freshLncrawlImage('https://site/cover.jpg?token=x')).toEqual({
      uri: 'https://site/cover.jpg?token=x',
    });
    expect(freshLncrawlImage(undefined)).toEqual({ uri: undefined });
  });
});
