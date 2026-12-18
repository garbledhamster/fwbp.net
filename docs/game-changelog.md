# Ice Fishing with Bryan changelog

Choose **Changelog** beside **Start** on the title screen. Open the build picker to jump by date or use **Older** and **Newer**. A screenshot opens in a separate viewer. **Zoom** enlarges it for dragging or keyboard scrolling. **Back** or Escape returns to the selected build. **Close** returns to the title.

## What the numbers mean

The numbers follow the site’s archived builds. Dates come from their publication commits. They do not establish when a player first reached the build on the live site. Game 1.0 appears at site build v53. The v101 entry covers the Campaign changes through 0667255. The v102 entry covers the shop, map, crossing and drilling changes through 338a9b6. The v103 entry adds Grant and Yendor through 1e631a14.

The backfill includes 80 entries between [v7](../v7/) and [v100](../v100/). The early [v7 publication commit](https://github.com/garbledhamster/fwbp.net/commit/fbda7d6b) introduced the game. Folders v1 through v6 have no playable game. The links in the archive are historical source files. Use the current reader for local review.

- v13–17, v29–30, v34, v36, v38, v43 and v49–51 have no separate game entry. Their archived game, Play, fishing art, map and vendor files matched the preceding build. Some shared site art, page layout and displayed build labels changed. The review found no separate player change to describe with confidence.
- v48 also kept those files, but [its footer](../v48/index.html) added a way to find the game.
- The [v77 archive](../v77/game/) omitted three files. Its screenshot shows the load error. The [v78 archive](../v78/game/) restores the missing files.
- Each dated image comes from the matching numbered folder at 177eae5. The pictures show the game as it looked in that build. Some changes, especially fixes to saving, are hard to show in a still image. To show the recovery prompts, the v98 capture interrupted a local save and the v99 capture reproduced a competing catch in a second tab. Screens captured with test gear, permits or progress used disposable local profiles.

## Add a build

1. Check the version, date and commit against source control. Keep unreleased changes in a single `preview` entry. When promoting it, rename the screenshot and update the reader test. The title uses the published build number. Leave earlier published entries intact. Never assign the next number based on a branch name.
2. Capture the matching revision in a fresh local profile. Block external traffic, APIs, counters, analytics, service workers and sockets before navigation. Save the actual game view at 16:9 in [assets/fishing/changelog](../assets/fishing/changelog/) as `vN.webp` or `preview.webp`. Check the result at phone size. Avoid personal details.
3. Add the entry at the top of [changelog.json](../game/changelog.json). Use the existing fields for the build, ISO date, title, one or two short player notes, a description of the visible screen and the source commit. Keep dates and builds in descending order. The reader requests only the selected image.
4. Run `node --test game/changelog.test.mjs` and `node game/changelog.browser.mjs` from the repository root. The browser test uses the project’s Playwright setup and serves local files through intercepted requests. Set `PLAYWRIGHT_MODULE` and `CHROME_PATH` if the local installation needs them. Set `SHOTS` to an existing output folder to save screenshots.
5. Before publishing, check a local archive copy through Play. Confirm the reader, JSON, game dependencies and images are present. Verify that the numbered path resolves its own images and that returning to Start still opens the outing menu.
