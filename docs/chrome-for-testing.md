# Use Chrome for Testing, not the owner's Chrome

Note from the ORBITERR session, 2026-12-25. Nothing in this repo's scripts was changed.

## The problem

The owner clicked the Chrome icon and saw no window.

1. A script launched `/Applications/Google Chrome.app` headless.
2. macOS then counted Chrome as already open.
3. The click went to that invisible Chrome, so no window opened.

Until this is fixed, the owner can open a window with `open -na "Google Chrome"`.

## The fix

Launch Chrome for Testing. It is a separate app for macOS (`com.google.chrome.for.testing`), so the icon is not affected.

On this Mac (M1 Max), Chrome for Testing 158 and Chrome 159 gave the same WebGPU adapter, the same Metal renderer and the same H.264, AAC and MP3 support.

## Where, in this repo

| File | Today |
|---|---|
| `tools/captures/supermarket.mjs` | owner's Chrome by default, `CHROME` overrides |
| `tools/trailer/shoot.mjs` | owner's Chrome by default, `CHROME` overrides |
| `tools/checks/coplanar.mjs` | owner's Chrome, written in the script, no override |
| `tools/perf/coldLoad.mjs`, `lensCost.mjs`, `turnPipelines.mjs`, `visorWaterCost.mjs` | path given on the command line, the usage comment shows the owner's Chrome |
| `tools/motion/smoke.mjs` | Chrome for Testing, but build 1234 is written in the path and is not installed |
| `tools/lookdev/session.mjs` | already looks for Chrome for Testing in Playwright's cache |
| `docs/RELAY.md` | two lines say to use the system Chrome, one of them for the Infinitex tests (`IX_CHROMIUM`) |

## How

1. Install the build this repo's `playwright-core` asks for. Today that is 1255, and only 1254 is installed (for Infinitex and ORBITERR). About 390 MB.

   ```bash
   PLAYWRIGHT_SKIP_BROWSER_GC=1 node node_modules/playwright-core/cli.js install --no-shell chromium
   ```

   `PLAYWRIGHT_SKIP_BROWSER_GC=1` stops Playwright from removing the builds other projects use.

2. Put the path in one shared module. Ask Playwright for it, do not write a build number:

   ```js
   import { chromium } from 'playwright-core';
   export const CHROME = process.env.CHROME ?? chromium.executablePath();
   ```

   If the file is missing, stop with the install command. Do not fall back to the owner's Chrome: the problem would come back unseen.

3. Use `CHROME` in the scripts above, then correct the two lines in `docs/RELAY.md`.

ORBITERR's version is `tests/chrome.mjs` (commit `5a629fe`).

## Watch out

Do not compare a new frame rate with one measured in the owner's Chrome. The two browsers could not be told apart in ORBITERR: the GPU was shared, and the same browser differed from itself by up to 83 %. Measure before and after with the same browser.
