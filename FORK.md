# Personal LNReader fork

Personal fork of [LNReader](https://github.com/LNReader/lnreader), cloned from upstream `dc394e8`. All fork work is on the **`personal`** branch; `master` is untouched upstream. Plugins still come from the official list, plus the personal repository in `slop/lnreader-sources` (Kat Reading Cafe, lncrawl).

Everything below has been confirmed working on the phone (OnePlus Nord N30, 2026-11-12), except the items marked _new_, which were added after that test.

## Features

**Merged global search.** On by default (the "Merged" chip toggles it). One row per novel across all sources, grouped by normalized title, ranked by title match, then by how many sources carry it. A novel on one source opens directly; one on several expands to a source picker. "In library" is marked.
Code: `src/screens/GlobalSearchScreen/components/MergedSearchResultsList.tsx`, `src/services/aggregate/merge.ts`.

**Combined browse ("Browse all sources").** Dashboard icon on the Browse search bar. Popular and Latest, one page from every source per round; novels on more sources rank higher. Order is live during the first round, then only appends. "Hide library" filter.
Code: `src/screens/browse/combined/`.

**Fixing bad matches** _(new)_. Long-press a merged result → "Merge with another result…", then tap the other one ("Undo merges into this" reverses it). Long-press a source inside a result → "Not the same novel" gives it its own row ("Same novel after all" puts it back). Saved in MMKV `MERGE_RULES`, used by both screens.
Code: `src/services/aggregate/mergeRules.ts`, `src/screens/browse/combined/MergeControls.tsx`.

**Failing sources** _(new: skipping)_. Failed sources are listed at the bottom of both screens; tapping one opens the site in the WebView, which clears most Cloudflare checks. A source that fails 3 times in a row is skipped for 24 hours, then tried again; skipped ones are listed with **Try again**. Saved in MMKV `SOURCE_HEALTH`.
Code: `src/screens/browse/combined/FailedSources.tsx`, `src/services/aggregate/sourceHealth.ts`.

**Cloudflare and rate limits** _(new, untested on the phone)_. Ideas taken from [lncrawl/scraper](https://github.com/lncrawl/scraper). Every plugin request (`fetchApi`, `fetchText`) now goes through a ladder that climbs only as far as it has to:

1. Plain request, at most 4 at a time per site.
2. If the answer is a Cloudflare check, a hidden WebView loads the page and passes it (up to 20 s), and the request is retried with the cookie. Requests to the same site share one solve.
3. If the site still rejects the request, the hidden WebView makes the request itself, and that site keeps using the WebView for 30 minutes. Text responses only; UTF-8 only.

A check that needs a tap ends as "Cloudflare check on … needs you: open the site in WebView" (the failed-source row still opens it), and isn't retried in the background for 5 minutes. A firewall block (Cloudflare 1010, 1020 and the like) is reported as such and not retried. A 429 waits for `Retry-After` and retries once if that is under 20 s; otherwise it fails at once with the wait, and later requests to that site are spaced out until it stops complaining. Being rate limited no longer counts towards the 3-failures skip. Default headers were also made consistent with a real browser request.
Code: `src/services/network/` (`ladder.ts`, `challenge.ts`, `pacing.ts`, `browserTier.ts`), `src/components/ChallengeSolver.tsx` (mounted in `App.tsx`), `src/plugins/helpers/fetch.ts`.

**Glossary (WTR-LAB style).** In the reader, select text → **Glossary** → type how it should read; it changes on the page at once and in every later chapter. Novel screen ⋮ → Glossary manages terms: add, edit (tap a row), delete, import from the clipboard (JSON `{"term": "replacement"}` or `term = replacement` lines), copy to the clipboard. Only text changes, never tags; the longest term wins; replacements don't chain.
_New:_ terms starting or ending with a Latin letter match whole words only ("Lin" leaves "Linda" alone; CJK terms are unaffected). The manager has **This novel / All novels**: all-novel terms apply everywhere, a novel's own term wins. **EPUB export** applies the glossary too. Downloaded chapters always did, since the reader applies it.
Code: `src/services/glossary/glossary.ts`, `src/screens/novel/components/GlossaryModal.tsx`, `src/screens/reader/components/Hooks/useTextModifications.ts`, `assets/reader/js/textRemover.js` (`performGlossary`), `src/services/epub/export.ts`.

**lncrawl tab.** Third Browse tab showing the lncrawl server's catalogue (default `https://lncrawl.bitanon.dev`), with a Sort filter; the Browse search bar searches lncrawl when you submit on this tab. Login: gear → plugin settings (stored on the phone only). Chips list your lncrawl libraries. Adding an lncrawl novel to the LNReader library adds it to an lncrawl library named `lnreader` (created on first use); removing or migrating it updates `lnreader` too. Other lncrawl libraries are never touched. lncrawl stays out of the Sources list, global search and combined browse.
_New:_

- In merged search, lncrawl's matches are added to existing rows as one more source. They never add rows of their own.
- Chapter images load from the server.
- A chapter still being crawled says queued/running and waits up to ~90 s; a failed crawl says why right away.
- Reading a chapter asks the server to crawl the next one if needed.
- Covers use the current login token when drawn, so they survive token expiry.
- Opening the tab once per session adds library novels missing from `lnreader` (e.g. from before mirroring).

Code: `src/screens/browse/components/LncrawlTab.tsx`, `src/services/lncrawl/` (`mirror.ts`, `cover.ts`), `withoutLncrawl` in `src/hooks/persisted/pluginSelectors.ts`. The plugin itself is `slop/lnreader-sources/standalone/lncrawl.js`.

**Upstream files touched** (kept small for merges): `GlobalSearchScreen.tsx` and `useGlobalSearch.ts`, `BrowseScreen.tsx`, `SourcesTab.tsx`, `useBrowseSource.ts` (filter change resets paging), `NovelScreen.tsx` and `NovelAppbar.tsx` (Glossary menu item), `WebViewReader.tsx` and `useTextModifications.ts`, `NovelQueries.ts` and `migrateNovel.ts` (lncrawl mirror calls), `ExportNovelAsEpubButton.tsx` and `epub/export.ts`, `NovelCoverImage.tsx`, `navigators/` (one route), `plugins/android/android-build-types.gradle` and `plugins/withAndroidCustomizations.js` (personal build), plus string files.

## The standalone app (LNReader+)

The **`personal`** build type is a normal app with the JS bundled in, so it runs with the PC off. App ID `com.rajarsheechatterjee.LNReader.personal`, name **LNReader+**, preview icon. It installs beside the official app and the debug build and shares no data with either.

**Signing key.** `%USERPROFILE%\.android-keys\lnreader-personal.jks`, with its passwords in `%USERPROFILE%\.gradle\gradle.properties` (`LNREADER_PERSONAL_*`). Both are outside every repo. **Back up both files.** Without them you can't install an update over LNReader+; you'd have to uninstall it (losing its data) and start over with a new key. If the properties are missing, the build falls back to the debug key.

**Build** (PowerShell; the init script is the Windows kapt fix below):

```powershell
cd slop\lnreader-fork
node scripts/generate-env-file.cjs --build-type Release
$env:CI = '1'; $env:EXPO_NO_GIT_STATUS = '1'
npx expo prebuild --platform android --no-install   # only after native or config-plugin changes; clears android/
# Reader page (assets/reader/*) changed but no prebuild? Copy it in, or the APK ships the old copy:
foreach ($d in 'css','js','fonts') { Copy-Item -Recurse -Force "assets\reader\$d\*" "android\app\src\main\assets\$d\" }
cd android
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'; $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"; $env:NODE_ENV = 'production'
.\gradlew.bat app:assemblePersonal -x lint -x test -PreactNativeArchitectures=arm64-v8a -I path\to\tmpdir.init.gradle
adb install -r app\build\outputs\apk\personal\app-personal.apk
```

**Windows path limit.** The release native build lives in `.cxx\RelWithDebInfo\…` under this deep checkout and goes over Windows' 260-character limit. It fails at `buildCMakeRelWithDebInfo` with `ninja: error: mkdir(VectorIconsMaterialDesignIcons_autolinked_build/…): No such file or directory`. `LNREADER_CXX_DIR=C:/lnrx` in `~/.gradle/gradle.properties` moves those files to a short folder. Building through a `subst` drive doesn't work: Expo autolinking fails in `settings.gradle`.

The APK is `android/app/build/outputs/apk/personal/app-personal.apk`. `-PreactNativeArchitectures=arm64-v8a` builds for the Nord only; drop it for an APK that runs on every phone (slower to build, bigger).

**Moving your library in.** In the debug app (or the official one): More → Backup → create a backup. In LNReader+: restore it. Then re-add the personal plugin repository and reinstall Kat Reading Cafe and lncrawl, and enter the lncrawl login again; plugins and their settings don't come with the backup.

**Plugin repository.** `slop/lnreader-sources` is published as [BananaCounty/lnr-plugins](https://github.com/BananaCounty/lnr-plugins) (public). In the app, add `https://raw.githubusercontent.com/BananaCounty/lnr-plugins/main/plugins.min.json` under Settings → Browse → Repositories; installs and updates then work anywhere. That repo pushes as BananaCounty through the SSH alias `github-bananacounty` (`~/.ssh/id_ed25519_bananacounty`); its README has the rebuild steps.

## Debug build (for development)

App ID `com.rajarsheechatterjee.LNReader.debug`. It loads JS from Metro on the PC, so the PC must be on and connected.

```powershell
cd slop\lnreader-fork\android
.\gradlew.bat app:installDebug -x lint -x test -PreactNativeArchitectures=arm64-v8a -I path\to\tmpdir.init.gradle
cd ..; npx expo start --dev-client --port 8081
adb reverse tcp:8081 tcp:8081
```

A stopped Metro shows "Unable to load script" and leaves a stale crash report that the app shows on its next launch. JS-only changes need only Metro.

**Windows kapt fix (needed on this PC).** Room's kapt runs in a JVM with no TEMP and fails on `C:\WINDOWS\sqlite-…sqlitejdbc.dll.lck`. Pass this init script with `-I`:

```groovy
// tmpdir.init.gradle
allprojects {
    tasks.matching { it.class.name.contains('KaptWithoutKotlincTask') }.configureEach {
        kaptProcessJvmArgs.add('-Djava.io.tmpdir=' + System.getenv('TEMP'))
    }
}
```

**Committing.** The husky pre-commit hook runs `npx lint-staged`. From Git Bash, put Node on the PATH and turn off MSYS argument mangling, or the hook fails:

```bash
export PATH="/c/Program Files/nodejs:$PATH"
MSYS=noglob git commit
```

## Tests

`npx jest src/screens src/services src/hooks src/components`: 89 suites, 432 tests, passing. `src/database` suites fail in the Claude sandbox ("unable to open database file", same on untouched files); run them in a normal terminal. `npx tsc --noEmit` is clean.

lncrawl plugin: `node standalone/lncrawl.check.mjs` in `slop/lnreader-sources` (fake server). `node standalone/lncrawl.live.mjs` runs it against the real server with the login in `%USERPROFILE%\.lncrawl-dev.json`; it's read-only, except that `chapter <id>` adds that chapter to your lncrawl reading history.

## Known limits

- Merging and splitting are by title and source only; the author isn't known until a novel's page is fetched.
- lncrawl: translation features aren't used. Library chips load when the tab opens; a library made on the site later appears after an app reload.
- The lncrawl glossary isn't imported: it maps original-language terms (e.g. Chinese names) to lncrawl's own machine-translation choices, so its terms never appear in English text.

## Still to do

1. **Genre browsing.** Plugin filter keys differ per site. Map genres per template (Madara covers 49 English sources, LightNovelWP 22, ReadNovelFull 8, Fictioneer 7, ReadWN 7), then pass the mapped value in `popularNovels(page, { filters })`.
2. **Browse page cache** (a few hours), so reopening combined browse is instant and doesn't hit every site again.

## Keeping up with upstream

```bash
git fetch origin
git switch personal
git merge origin/master
```

Most fork code lives in new files, so conflicts should stay within the small edits listed under "Upstream files touched".
