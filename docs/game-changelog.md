# Ice Fishing with Bryan changelog

Choose **Changelog** beside **Start** on the title screen. Open the build picker to jump by date or use **Older** and **Newer**. Use the arrows under a picture to see the other screenshots or comparisons in that build. Visual changes can show Before and After together, with a short callout below each image. A screenshot opens in a separate viewer. **Zoom** enlarges it for dragging or keyboard scrolling. **Back** or Escape returns to the selected build. **Close** returns to the title.

## What the numbers mean

The numbers follow the site’s archived builds. Dates come from their publication commits. They do not establish when a player first reached the build on the live site. Game 1.0 appears at site build v53. The v101 entry covers the Campaign changes through 0667255. The v102 entry covers the shop, map, crossing and drilling changes through 338a9b6. The v103 entry adds Grant and Yendor through 1e631a14.

The backfill includes 80 entries between [v7](../v7/) and [v100](../v100/). The early [v7 publication commit](https://github.com/garbledhamster/fwbp.net/commit/fbda7d6b) introduced the game. Folders v1 through v6 have no playable game. The links in the archive are historical source files. Use the current reader for local review.

- v13–17, v29–30, v34, v36, v38, v43 and v49–51 have no separate game entry. Their archived game, Play, fishing art, map and vendor files matched the preceding build. Some shared site art, page layout and displayed build labels changed. The review found no separate player change to describe with confidence.
- v48 also kept those files, but [its footer](../v48/index.html) added a way to find the game.
- The [v77 archive](../v77/game/) omitted three files. Its screenshot shows the load error. The [v78 archive](../v78/game/) restores the missing files.
- The backfilled images through v100 come from the matching numbered folder at 177eae5. The pictures show the game as it looked in that build. Some changes, especially fixes to saving, are hard to show in a still image. To show the recovery prompts, the v98 capture interrupted a local save and the v99 capture reproduced a competing catch in a second tab. Screens captured with test gear, permits or progress used disposable local profiles.

## Add a build

1. Check the version, date and commit against source control. Keep unreleased changes in a single `preview` entry. When promoting it, rename the screenshot and update the reader test. The title uses the published build number. Leave earlier published entries intact. Never assign the next number based on a branch name.
2. Capture the matching revision in a fresh local profile. Block external traffic, APIs, counters, analytics, service workers and sockets before navigation. Save each actual game view at 16:9 in [assets/fishing/changelog](../assets/fishing/changelog/) as `vN.webp` and, for additional scenes, `vN-short-description.webp`. Use `preview` for unreleased work. Check the result at phone size. Avoid personal details.
3. Add the entry at the top of [changelog.json](../game/changelog.json). Use the existing fields for the build, ISO date, title, player notes, a description of the visible screen and the source commit. For multiple scenes add `screenshots`, an ordered array of `{ "file": "vN.webp", "caption": "Short caption", "alt": "Description of what the picture shows." }` objects. Include the original image as the first object. Entries without the array still use `vN.webp` and the entry’s `alt`. For visible changes use `comparisons` instead of a gallery: an ordered array of `{ "title": "Catch panel", "before": { "file": "vN-before.webp", "alt": "Description of the old view", "callout": "Short note" }, "after": { "file": "vN-after.webp", "alt": "Description of the new view", "callout": "Short note" } }`. Capture matching views from the actual revisions, record their provenance, and use concise callouts to direct attention. Each pair is requested only when selected. Keep dates and builds in descending order. The reader requests only the selected image or comparison.
4. Run `node --test game/changelog.test.mjs game/changelog-gallery.test.mjs` and `node game/changelog.browser.mjs` from the repository root. The browser test uses the project’s Playwright setup and serves local files through intercepted requests. Set `PLAYWRIGHT_MODULE` and `CHROME_PATH` if the local installation needs them. Set `SHOTS` to an existing output folder to save screenshots.
5. Before publishing, check a local archive copy through Play. Confirm the reader, JSON, game dependencies and images are present. Verify that the numbered path resolves its own images and that returning to Start still opens the outing menu.

## Additional capture provenance

The added scenes were captured in isolated, disposable local profiles at 1280 × 720 from the numbered archives. The archive trees at the candidate commit match their original publication trees: v102 `5a4b350` / `635d3588`, v103 `343ea24` / `99b28a65`, and v104 `b4f328e` / `bfe81ac1`. These are archive publication commits; the entry `commit` fields record the corresponding game changes. The archives themselves were not edited.

- **v102 Start, key and notes:** open Campaign, open Start; return to the map, open Map key; close it and select A3 for Fishing notes. No seeded progress.
- **v103 Grant:** claim the free permit in a disposable profile, open Campaign and walk to A3. A deterministic random draw selects Grant; steer right and meet him. The quest is the archive’s own saved-day result.
- **v104 Restore lake:** open Practice, choose Yellow perch, then open Pause. Restore lake appears in the archived menu.

[The capture script](../game/changelog-capture.browser.mjs) uses the real archived game, blocks external requests, service workers and WebSockets, and records PNGs to `SHOTS`. Serve the repository locally on `127.0.0.1:18835`, set `PLAYWRIGHT_MODULE` to the Playwright module URL and `CHROME_PATH` to a local browser, then run `node game/changelog-capture.browser.mjs`. Convert the five PNGs to WebP (RGB, quality 82, method 6) without cropping; inspect the result. Keep the existing descriptions and any image credits when replacing or adding pictures. Never manufacture historical game screens.

### Six additional historical views

Captured at 1280 × 720 with [the history capture script](../game/changelog-history-capture.browser.mjs) from the unmodified numbered archives. Each entry retains its original image first: v101 ride picker, v99 competing-catch prompt, v95 catch showcase, v78 fish finder, v66 drilling controls and v53 outing menu. The new scenes show:

- v101: claim the free permit, choose A3 and walk toward the visible fellow angler.
- v99: start Bryan’s Tutorial, touch the water and confirm the Tutorial remains active.
- v95: claim the free permit and walk to A3 until thin ice opens the Pull up recovery controls.
- v78: use a disposable profile with the free permit and a visiting angler at B1; open Campaign and select that occupied spot.
- v66: open the tackle shop, choose Augers and select the cordless auger.
- v53: open Tutorial → Practice and show the fishing scene.

The script blocks external requests, service workers and WebSockets, uses seeded random draws and disposable local profiles, and writes PNGs to `SHOTS`. Serve the repository containing those original numbered folders on `127.0.0.1:18835`; set `PLAYWRIGHT_MODULE` and `CHROME_PATH` as above. Convert each PNG to `vN-more.webp` with the same WebP settings. The v99, v95, v78, v66 and v53 archive trees match `177eae5`; v101 matches its publication commit `72c84cf` (tree `7c7918ba`).

### v105 picture provenance

The v105 pictures were captured before the final visual fixes. Four 1280 × 720 captures come from `69f6cdae88a84fc806340b84569e627ab14bd5d2` via [the preview capture script](../game/changelog-preview-capture.browser.mjs). It uses a fresh disposable profile for each screen, blocks external requests and sockets, and disables service workers. From the homepage: choose Tutorial → Practice for the picker, and open Campaign → A3 → Walk for the thin ice warning. In a separate Campaign, lower the lure and jig to show the outing and search clocks. For Day Recap, the script seeds an A3 roster with deterministic random `.72`, records a controlled 25-inch pike through the profile command, then ends the day and packs gear through the normal interface. This is a fixture, not a claimed player catch. With a local server on port 18835, set `SHOTS`, `PLAYWRIGHT_MODULE` and `CHROME_PATH`, then run the script. Convert the four PNGs to RGB WebP at quality 82, method 6; the recap is `preview.webp`. The v105 entry identifies the game fix commit; these four pictures retain their stated earlier capture source.


### v106 picture provenance

The two 1280 × 720 pictures show the map at game commit `7ad664bdcb001b4ef00e0c3e1d2166816ae96c80`. The capture used a disposable synthetic profile with a three-hole allowance, B1 open and previously visited, and B2 undrilled in daytime. B2 shows the new-hole notes; B1 shows the free return. The local capture blocked external requests, sockets and service workers. These are fixture views, not a player's progress. The PNGs were converted without cropping to RGB WebP at quality 82, method 6.


### v107 picture provenance

The three pictures show game commit `756c6a8592cd3654d26240afcecac2ed48c520fb`. The lead image uses a 640 × 360 landscape phone viewport at device scale factor 2; the other two use a 1280 × 720 desktop viewport. The isolated capture used fresh disposable profiles, a free permit and deterministic draws. The player fell through thin ice on the way to A3, pulled up six times and deliberately chose Talk to angler. The local capture blocked external requests, APIs, counters, sockets and service workers. The PNGs were converted without cropping to 1280 × 720 RGB WebP at quality 82, method 6.


### v108 picture provenance

The two pictures show game commit `462febffe552d43832869207b48e4ccf67f5d447` in a 1280 × 720 desktop viewport. An isolated capture used a fresh disposable profile, a free permit and deterministic draws. At A3 the player pressed Escape during recovery after three pulls, resumed and pressed Enter to make the fourth pull. The capture blocked external requests, APIs, counters, sockets and service workers. The PNGs were converted without cropping to RGB WebP at quality 82, method 6. The pictures illustrate keyboard pause and resume; automatic interruption was checked separately.


### v109 picture provenance

The two pictures show game commit `2452cd78340ba52a54e6f778b9f7d9f222d6aaac` in a 1280 × 800 desktop viewport. A fresh disposable profile had one practice point. An isolated capture aborted one queued IndexedDB write, then retried with Enter. The first picture shows the error and unchanged point; the second shows rank one and the spent point. Reload confirmed persistence. The capture blocked external requests, APIs, counters, sockets and service workers. The PNGs were converted without cropping to RGB WebP at quality 82, method 6.


### v110 picture provenance

The landscape (568 × 320) and portrait (390 × 844) pictures show game commit `5a38d855455a1b214c83b09189f087e15d257741` in browser emulation. Both show the same saved yellow perch. They came from `catch26-accept-final/receipt-568x320.png` and `catch26-accept-final/receipt-390x844.png`, respectively. The PNGs were converted without cropping to RGB WebP at quality 82, method 6. These are not physical-phone captures.


### v111 picture provenance

The landscape (568 × 320) and portrait (390 × 844) pictures show game commit `38b5638e0b3976cdab964c2eb809da5bc83f92e9` in browser emulation. They came from `compact111-accept/receipt-568x320.png` and `compact111-accept/receipt-390x844.png`. The PNGs were converted without cropping to RGB WebP at quality 82, effort 6. These are not physical-phone captures.


### v112 picture provenance

The portrait (390 × 844) and landscape (568 × 320) pictures show game commit `1d40cc4330b9b5dcd5b2b487be0cabcac8cc7757` in browser emulation. They came from `catch-coins-qa/touch-before.png` and `catch-coins-qa/keyboard-after.png`. The PNGs were converted without cropping to RGB WebP quality 82, effort 6. These are not physical-phone captures.


### v113 picture provenance

The before and after images show the first v105 Changelog picture at 1205 × 660 in browser emulation, from `changelog113-qa/baseline-1205x660-v105.png` and `changelog113-qa/after-1205x660-v105.png`. The after uses product commit `6856343797332f6a203090b93fa7056ea3123478`. Nine historical catch pictures were recaptured from their respective historical builds without altering application source or painting out pixels; focus was moved before capture. The v95 picture now shows a real yellow perch rather than the former rock bass. See `changelog113-recapture/PROVENANCE.md` for source commits and capture details. Images were converted without cropping to RGB WebP quality 82, effort 6. These are emulated views, not physical-device captures.
