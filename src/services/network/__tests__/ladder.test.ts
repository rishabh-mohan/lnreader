import { ladderFetch, resetLadder } from '../ladder';
import { resetPacing } from '../pacing';
import {
  BrowserHost,
  attachBrowserHost,
  onBrowserMessage,
  resetBrowserTier,
} from '../browserTier';
import { classifyCloudflareBody, retryAfterMs } from '../challenge';

const URL = 'https://site.test/novel/1';
const page = (body: string, status = 200, headers = {}) =>
  new Response(body, { status, headers });
const challenge = () =>
  page('<title>Just a moment...</title>', 403, { 'cf-mitigated': 'challenge' });

const fetchMock = jest.fn();

/** A WebView stand-in: `onLoad` decides what the loaded page reports. */
const attach = (
  onLoad: (uri: string) => object | null,
  onInject: (js: string) => object | null = () => null,
) => {
  const host: BrowserHost = {
    load: jest.fn(uri => {
      const message = onLoad(uri);
      if (message) {
        setTimeout(() => onBrowserMessage(JSON.stringify(message)), 0);
      }
    }),
    inject: jest.fn(js => {
      const reply = onInject(js);
      if (reply) {
        const id = Number(/m\.id=(\d+)/.exec(js)![1]);
        setTimeout(() => onBrowserMessage(JSON.stringify({ ...reply, id })), 0);
      }
    }),
    unload: jest.fn(),
  };
  attachBrowserHost(host);
  return host;
};

describe('fetch ladder', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetLadder();
    resetPacing();
    resetBrowserTier();
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });
  afterEach(() => jest.useRealTimers());

  /** Run a promise to the end while fake time moves on. */
  const settle = async <T>(promise: Promise<T>) => {
    let done = false;
    const outcome = promise.then(
      value => ({ value }),
      (error: Error) => ({ error }),
    );
    outcome.then(() => (done = true));
    while (!done) {
      await jest.advanceTimersByTimeAsync(1000);
    }
    return outcome as Promise<{ value?: T; error?: Error }>;
  };

  it('returns an ordinary response untouched', async () => {
    fetchMock.mockResolvedValue(page('hello'));
    const { value } = await settle(ladderFetch(URL));
    expect(await value!.text()).toBe('hello');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('passes a non-Cloudflare 403 through to the plugin', async () => {
    fetchMock.mockResolvedValue(page('nope', 403, { server: 'nginx' }));
    expect((await settle(ladderFetch(URL))).value!.status).toBe(403);
  });

  it('names a challenge it has no browser to solve', async () => {
    fetchMock.mockResolvedValue(challenge());
    const { error } = await settle(ladderFetch(URL));
    expect(error!.message).toMatch(/Cloudflare check on site\.test/);
  });

  it('solves a challenge in the hidden browser, then retries', async () => {
    fetchMock
      .mockResolvedValueOnce(challenge())
      .mockResolvedValueOnce(page('chapter'));
    const host = attach(uri => ({ page: uri, challenge: false }));
    const { value } = await settle(ladderFetch(URL));
    expect(await value!.text()).toBe('chapter');
    expect(host.load).toHaveBeenCalledWith(URL);
  });

  it('shares one solve between requests to the same site', async () => {
    let cleared = false;
    fetchMock.mockImplementation(async () =>
      cleared ? page('ok') : challenge(),
    );
    const host = attach(uri => {
      cleared = true;
      return { page: uri, challenge: false };
    });
    const both = Promise.all([ladderFetch(URL), ladderFetch(URL + '?p=2')]);
    expect((await settle(both)).value).toHaveLength(2);
    expect(host.load).toHaveBeenCalledTimes(1);
  });

  it('gives up when the check needs a tap, and does not re-solve at once', async () => {
    fetchMock.mockImplementation(async () => challenge());
    const host = attach(uri => ({ page: uri, challenge: true }));
    expect((await settle(ladderFetch(URL))).error!.message).toMatch(/WebView/);
    expect((await settle(ladderFetch(URL))).error!.message).toMatch(/WebView/);
    expect(host.load).toHaveBeenCalledTimes(1);
  });

  it('fetches inside the browser when the cookie alone is rejected', async () => {
    fetchMock.mockImplementation(async () => challenge());
    const host = attach(
      uri => ({ page: uri, challenge: false }),
      () => ({ status: 200, url: URL, headers: [], text: 'from browser' }),
    );
    const { value } = await settle(ladderFetch(URL));
    expect(await value!.text()).toBe('from browser');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // the site is remembered: the next request goes straight to the browser
    await settle(ladderFetch(URL));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(host.inject).toHaveBeenCalledTimes(2);
    expect(host.load).toHaveBeenCalledTimes(1);
  });

  it('reports a firewall block without trying to solve it', async () => {
    fetchMock.mockResolvedValue(
      page('error code: 1020', 403, { server: 'cloudflare' }),
    );
    const host = attach(uri => ({ page: uri, challenge: false }));
    const { error } = await settle(ladderFetch(URL));
    expect(error!.message).toMatch(/refused.*1020/);
    expect(host.load).not.toHaveBeenCalled();
  });

  it('waits out a 429 and retries once', async () => {
    fetchMock
      .mockResolvedValueOnce(page('', 429, { 'retry-after': '3' }))
      .mockResolvedValueOnce(page('ok'));
    const started = Date.now();
    const { value } = await settle(ladderFetch(URL));
    expect(await value!.text()).toBe('ok');
    expect(Date.now() - started).toBeGreaterThanOrEqual(3000);
  });

  it('fails fast when asked to stay away for long, and keeps away', async () => {
    fetchMock.mockResolvedValue(page('', 429, { 'retry-after': '600' }));
    expect((await settle(ladderFetch(URL))).error!.message).toMatch(
      /^Rate limited by site\.test: try again in 600s/,
    );
    expect((await settle(ladderFetch(URL))).error!.message).toMatch(
      /^Rate limited/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('diagnosis', () => {
  it('reads Cloudflare bodies', () => {
    expect(classifyCloudflareBody('window._cf_chl_opt={}').kind).toBe(
      'challenge',
    );
    expect(classifyCloudflareBody('error code: 1015').kind).toBe('throttled');
    expect(
      classifyCloudflareBody('<span class="cf-error-code">1010</span>'),
    ).toEqual({ kind: 'blocked', code: '1010' });
    expect(classifyCloudflareBody('Forbidden').kind).toBe('ok');
  });

  it('reads Retry-After as seconds or a date', () => {
    expect(retryAfterMs(page('', 429, { 'retry-after': '5' }))).toBe(5000);
    expect(
      retryAfterMs(
        page('', 429, { 'retry-after': 'Thu, 01 Jan 1970 00:00:10 GMT' }),
        0,
      ),
    ).toBe(10000);
    expect(retryAfterMs(page(''))).toBeUndefined();
  });
});
