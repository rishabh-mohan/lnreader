import { originOf } from './challenge';

/**
 * A hidden WebView used as the "real browser" tier (idea from lncrawl/scraper's
 * clearance tier). It does two jobs, one at a time:
 *
 * - solveChallenge: load the page so the browser passes the check. The cookie
 *   it earns lands in the jar that fetch() shares, so the request is retried
 *   normally.
 * - browserFetch: for sites that still reject fetch() with the cookie (it is
 *   tied to the browser's own network fingerprint), make the request from
 *   inside the cleared page, so the solver and the fetcher are one identity.
 *
 * <ChallengeSolver /> owns the WebView and attaches itself here. Without it
 * (tests, a background task after the UI is gone) both jobs report "unavailable".
 */
export interface BrowserHost {
  load(uri: string): void;
  inject(js: string): void;
  unload(): void;
}

export interface FetchInitLike {
  method?: string;
  headers?: Record<string, string> | Headers;
  body?: unknown;
}

/** Checks that pass without a tap take a few seconds; the rest need the user. */
const PAGE_TIMEOUT = 20_000;
const FETCH_TIMEOUT = 30_000;
const IDLE_UNLOAD = 60_000;
/** Don't re-run a hidden solve that just failed on every request to the site. */
const RETRY_SOLVE_AFTER = 5 * 60_000;

/** Runs after every page load in the hidden WebView. */
export const PROBE_SCRIPT = `window.ReactNativeWebView.postMessage(JSON.stringify({page:location.href,challenge:typeof window._cf_chl_opt!=='undefined'}));true;`;

let host: BrowserHost | null = null;
let queue: Promise<unknown> = Promise.resolve();
/** Origin of the cleared page now loaded, if any. */
let pageOrigin: string | undefined;
let pageWaiter: ((cleared: boolean) => void) | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
const fetchWaiters = new Map<number, (reply: any) => void>();
const solving = new Map<string, Promise<boolean>>();
const unsolvedUntil = new Map<string, number>();

export const attachBrowserHost = (attached: BrowserHost) => {
  host = attached;
  return () => {
    if (host === attached) {
      host = null;
      pageOrigin = undefined;
      pageWaiter?.(false);
    }
  };
};

export const onBrowserMessage = (data: string) => {
  let message: any;
  try {
    message = JSON.parse(data);
  } catch {
    return;
  }
  if (typeof message?.page === 'string') {
    // A challenge page navigates on its own once passed, and reports again.
    if (!message.challenge && originOf(message.page)) {
      pageOrigin = originOf(message.page);
      pageWaiter?.(true);
    }
  } else if (typeof message?.id === 'number') {
    fetchWaiters.get(message.id)?.(message);
  }
};

export const onBrowserLoadError = () => pageWaiter?.(false);

const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(() => {
    clearTimeout(idleTimer);
    return job();
  });
  queue = run
    .catch(() => {})
    .then(() => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        pageOrigin = undefined;
        host?.unload();
      }, IDLE_UNLOAD);
    });
  return run;
};

const openPage = (url: string) =>
  new Promise<boolean>(resolve => {
    if (!host) {
      resolve(false);
      return;
    }
    pageOrigin = undefined;
    const finish = (cleared: boolean) => {
      clearTimeout(timer);
      pageWaiter = null;
      resolve(cleared);
    };
    const timer = setTimeout(() => finish(false), PAGE_TIMEOUT);
    pageWaiter = finish;
    host.load(url);
  });

/** Let the hidden browser pass the check on `url`. False: it needs the user. */
export const solveChallenge = (url: string): Promise<boolean> => {
  const origin = originOf(url);
  if (!host || !origin || (unsolvedUntil.get(origin) ?? 0) > Date.now()) {
    return Promise.resolve(false);
  }
  let run = solving.get(origin);
  if (!run) {
    // requests to one site that hit the check together share one solve
    run = enqueue(() => openPage(url)).then(cleared => {
      solving.delete(origin);
      if (!cleared) {
        unsolvedUntil.set(origin, Date.now() + RETRY_SOLVE_AFTER);
      }
      return cleared;
    });
    solving.set(origin, run);
  }
  return run;
};

const serialize = (url: string, init?: FetchInitLike) => {
  const headers: Record<string, string> = {};
  if (typeof (init?.headers as Headers)?.forEach === 'function') {
    (init!.headers as Headers).forEach((value, key) => {
      headers[key] = value;
    });
  } else {
    Object.assign(headers, init?.headers);
  }
  const request: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body?: string;
    form?: [string, string][];
  } = { url, method: init?.method || 'GET', headers };
  const body = init?.body;
  if (typeof body === 'string') {
    request.body = body;
  } else if (body != null) {
    // React Native's FormData keeps its fields in _parts
    const parts = (body as { _parts?: [string, unknown][] })._parts;
    if (
      !Array.isArray(parts) ||
      parts.some(part => typeof part[1] !== 'string')
    ) {
      return null;
    }
    request.form = parts as [string, string][];
  }
  return request;
};

const fetchScript = (id: number, request: object) => `(function(){
var r=${JSON.stringify(request)};
var post=function(m){m.id=${id};window.ReactNativeWebView.postMessage(JSON.stringify(m));};
var init={method:r.method,headers:r.headers,credentials:'include'};
if(r.form){init.body=new FormData();r.form.forEach(function(p){init.body.append(p[0],p[1]);});}
else if(r.body!=null){init.body=r.body;}
fetch(r.url,init).then(function(res){return res.text().then(function(text){
var h=[];res.headers.forEach(function(v,k){h.push([k,v]);});
post({status:res.status,url:res.url,headers:h,text:text});});})
.catch(function(e){post({error:String(e)});});
})();true;`;

/**
 * Make the request from inside the cleared page. Null: this tier can't serve
 * the call (no WebView, check not passed, a body it can't carry). Text only.
 */
export const browserFetch = (
  url: string,
  init?: FetchInitLike,
): Promise<Response | null> => {
  const origin = originOf(url);
  const request = serialize(url, init);
  if (!host || !origin || !request) {
    return Promise.resolve(null);
  }
  return enqueue(async () => {
    if (pageOrigin !== origin) {
      // in-page requests must be same-origin, so stand on the site's own page
      if (!(await openPage(origin + '/')) || pageOrigin !== origin) {
        return null;
      }
    }
    const id = nextId++;
    const reply = await new Promise<any>(resolve => {
      const finish = (value: any) => {
        clearTimeout(timer);
        fetchWaiters.delete(id);
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), FETCH_TIMEOUT);
      fetchWaiters.set(id, finish);
      host?.inject(fetchScript(id, request));
    });
    if (typeof reply?.status !== 'number' || typeof reply.text !== 'string') {
      return null;
    }
    try {
      return new Response(reply.text, {
        status: reply.status,
        headers: reply.headers,
        url: reply.url, // the React Native Response takes the final URL here
      } as ResponseInit);
    } catch {
      return null;
    }
  });
};

export const resetBrowserTier = () => {
  clearTimeout(idleTimer);
  host = null;
  queue = Promise.resolve();
  pageOrigin = undefined;
  pageWaiter = null;
  fetchWaiters.clear();
  solving.clear();
  unsolvedUntil.clear();
};
