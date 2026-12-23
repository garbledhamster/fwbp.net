# Ice Fishing with Bryan · live game hot fixes

<!-- kal:overview
After drilling, some players see black water where the fish and lake should be. This repair keeps the lake visible and gives the player a way to restore the view if rendering fails.

Open the game on Bryan’s site and choose Start Game. The outing board should fill the screen. Bryan and the lake introduce the choices at the top, and short painted signs lead into the game below.

On a slow connection the lake loading screen shows completed game assets before Start appears. The lettering carries through the return and settings buttons as well as the larger painted signs.

This spec also follows the next two interactions Joe called out. Turning the auger should look like cutting into ice. When a saved fish earns coins, its reward should look ready to collect and clearly show when it has been paid. Once the line drops, the painted ice opening, weed beds and rocky reef should put the player in the same Mille Lacs shown in the design proof. Follow a yellow perch into the catch card and My Lake to see its matching full illustration. At the title screen Bryan should already look like he’s out fishing. The lake and its fishing areas need their own recognizable artwork. At Choose an outing, the angler pulls his sled toward the tent on Mille Lacs. Campaign opens from a painted lake map. The active game fills the available device screen from the title through fishing. Four painted scenes show what opens behind each sign. The brass corner studs should stay round as the signs change size.
-->

## Problem Statement

<!-- kal:section
A problem statement records what the player sees before a fix. Joe’s screenshot shows a tall hero beside four buttons with space left below. The reward control also looks inactive while a reward is available. Joe also found that fishing still shows the old water, even though the team had already painted the lake. The same gap showed up in the fish. Live encounters still use the older shapes. On the title screen the close-up only shows Bryan holding up a lure. In v56 both a rocky reef and the soft deep basin share the reef painting.
-->

Joe wants the outing menu to use the whole device. The left-hand hero and long button copy compete with the illustrations. The type on the main screen feels disconnected from a painted bait-shop sign. Drilling needs visible contact with the ice. An available Collect Reward looks grey, then becomes read-only after use. On December 1 Joe reported that the generated underwater scenes were missing from play. The live v55 fishing field still uses the site gradient and vector ice ceiling. After the scenery release, Joe asked for the better fish sprites too. V56 still uses vector fish in play and in the saved catch. Joe’s title screenshot shows the older close-up. He asked for the fishing action avatar used on the main page. Joe also asked that every lake have a designed image representing the lake and the particular area where the player fishes.

## Solution

<!-- kal:section
A solution describes the experience. A player can identify an outing from the art and its caption, watch the auger cut, and tell whether a reward is waiting or already paid. Under the ice the active fish and jig should read clearly against the original location artwork. Each of the six catchable fish has a compact sprite for movement and a full illustration for looking at the catch. The title screen should introduce Bryan with the homepage pose. On Mille Lacs, an angler who moves off a rocky edge into the deep basin should see the bottom change.
-->

Make the outing board fill the viewport, with a lake panorama across the top, illustrated choices underneath and a return control below them. Use short painted captions for actions and readable supporting type. Show a stationary ice surface, a moving auger and shavings that build with drilling progress. Give an available reward a bright claim action and a collected reward a readable receipt. Restore the original Mille Lacs cutaways behind the live line and fish in Tutorial, Campaign and solo Practice. Restore all six illustrated fish pairs across those modes, the catch card, Day Recap and My Lake. Reuse the main homepage hero avatar on the game title. Give each playable lake and its distinct fishing habitats identifiable scenery. Complete the existing Mille Lacs set with a soft-bottom deep basin.

## User Stories

<!-- kal:section
These eleven stories name the player and the effect they should notice. The first two concern choosing an outing. The third and fourth follow the player onto the ice and into My Lake. The fifth describes the place the angler sees through the hole. The sixth follows one fish from the water to the angler’s collection. The seventh is the player’s first impression of Bryan before starting the game. The eighth is what changes visually when the angler chooses a different area. The ninth and tenth cover activity-specific scenes and the corner hardware on resizable cards. The eleventh covers the continuous game screen and returning to the site.
-->

1. As a desktop or phone player, I want the whole outing board to fit my screen so I can see the hero, the choices and the way back.
2. As a player choosing a mode, I want short painted labels so I can recognize Campaign, Tutorial and solo Practice, the shop and skills at a glance.
3. As a player drilling a hole, I want each turn to show the bit cutting deeper so I can see my progress even with reduced motion.
4. As a player with a saved catch, I want to distinguish an available reward from a collected one so I know whether there is an action to take.
5. As an angler lowering my jig, I want to recognize the shore, weed edge or rocky reef and see the fish against the painted water on my phone or desktop.
6. As an angler, I want to recognize the fish approaching my lure and see the same markings in its catch illustration and saved record.
7. As a player opening the game, I want to see Bryan out fishing in the same pose that welcomes me on the homepage.
8. As a player moving between fishing areas, I want the shoreline and underwater habitat to show which lake and area I chose.
9. As a player choosing an outing, I want the sled and tent to introduce the outing, with a lake map for Campaign and a clear picture of each activity.
10. As a player on a phone or desktop, I want brass fasteners to stay round when a card gets taller or wider.
11. As a player, I want the game to use my device’s available screen from the title through an outing, keep its controls reachable when I rotate or resize, and return me to the site when I exit.

## Implementation Decisions

<!-- kal:section
These decisions tell the implementer what the player will see. Joe supplied the layout and the bait-shop direction. Brush lettering is the first proposed treatment within that direction. The lake artwork already exists. Which painting appears should follow the hole the player chose. The compact and full fish artwork were designed as pairs, with the hook registered to each species’ mouth. The existing homepage hero is Bryan kneeling with the pike and jigging rod. The map already identifies deep basin and reef edge holes separately. Use those habitats when selecting the painting. Reserve the lure-holding sticker for merchandise or site use. Give each outing button a scene that shows its destination, including Marnie in her own shop. Preserve the painted sign font Joe liked.
-->

- The full-screen layout applies to Choose an outing. Use one hero above the cards. Wide screens get four cards in a row. Portrait phones get two columns. Keep Back to site below the choices and all controls reachable in short landscape or enlarged text.
- Use the existing Mille Lacs and Bryan illustrations. Compare enamel sign, brush lettering and tackle-box stencil mockups. Use brush lettering for the first live pass. Give the title screen’s actions the same lettering. Present Practice as a short caption under Tutorial. Keep detailed instructions in accessible descriptions and existing menu help.
- Show drilling progress against fixed ice. Move the auger, expose shavings as the hole deepens, and let reduced-motion players see the current cut immediately. Keep existing turn, skip and completion controls.
- In My Lake and Day Recap, distinguish available, saving, collected and empty rewards with legible text and styling. A successful claim identifies its receipt. A failed claim can be retried. Use the existing coin and save rules. Adding fish species or changing tackle is a separate request.
- Use the Edition 03 dawn shore, daylight, dusk, weed-edge and deep-reef originals. Use shore for Bryan’s lesson and the shallow starter pocket, weed edge for the deeper starter spot, and the rocky reef for reef-edge holes. The deep-basin painting is specified below. Practice uses the daylight shore. Carry the existing outing light through the artwork. Align the painted opening with the live line. Keep one continuous water column as the player changes depth.
- Restore the six original pairs for yellow perch, northern pike, walleye, rock bass, smallmouth bass and muskie. Use the compact frame for distant swimmers and small selectors. The original 64-pixel frame softens when enlarged on the active fish. For the fish the player hooks, fit its high-resolution painted master to the same gameplay silhouette and mouth registration. Use the full illustration at its natural proportions for the catch and record details. Keep the painted snout on the lure in both directions and preserve the current hit area, fish sizes and saved specimens. The field guide retains its existing reference art for the other species.
- Use the homepage hero artwork on the game title. Bryan is kneeling with a northern pike, rod and Five of Diamonds lure. Keep the face, rod and fish visible in the tent with room for the title, Start and Exit.
- Each playable lake gets location-specific artwork. Within a lake use the actual selected habitat. For Mille Lacs, retain the shallow shore and weed edge, keep rock and gravel at the reef edge, and add a deep-basin painting with an open water column over a gently sloping mud flat. The Minnesota DNR habitat report describes these features at lake scale. The scene is an illustration of the habitat. Future lakes need their own researched art before release.

- On Choose an outing, show a full-body fishing action with Bryan working a short ice rod. Remove the lure-holding close-up throughout the current game. Keep the established homepage pike avatar on the separate title screen.
- Commission four individual thumbnails. Campaign shows a trip out onto Mille Lacs. Tutorial shows someone learning to jig and can carry into the lesson itself. Skills shows the angler developing a technique. Tackle shop shows Marnie behind her counter in one continuous illustration. Use this shop image inside the shop as well. Keep the approved Carter One lettering, the existing actions and their accessible names.
- Scale the card and callout edges while keeping their painted brass fasteners proportional in resting, focused and pressed states.

- Joe selected the v59 Campaign sled painting for the outing hero. This supersedes the v59 jigging pose and the sled’s placement on Campaign. Keep the angler, sled and tent legible across portrait, landscape and desktop. Give Campaign a painted map based on the playable Mille Lacs shoreline.
- Fill the available browser viewport throughout the active game. Compose primary screens and the fishing field to the device, keep actions inside safe insets, and give contextual prompts enough space above the game. Restore the ordinary site on exit.

## Testing Decisions

<!-- kal:section
Each ticket has one focused check through its normal screen. The menu check exercises size and navigation. Drilling and rewards are checked through their visible state changes. For the lake, follow the jig from the ice into the water and compare the actual scene with the source painting. For fish, check all six assets, then follow a catch through the actual screens. Check the title next to the homepage hero at phone and desktop sizes. Enter a reef and a basin from the map and compare them at depth. Open the outing menu on desktop and phone, inspect Bryan from cap to boots and open each painted choice. Look at round studs on a tall card, a wide card and its callout.
-->

Open the game from the site. Check the board and buttons at desktop, portrait-phone and short landscape sizes and use the way back. Check that the lettering loads, its captions fit and Practice is discoverable. Turn the drill, observe the cut, then enter the hole. Check the reduced-motion state. Open an earned reward, collect it and reopen it. The balance must increase once and the receipt must persist. Enter the three public modes through Play. On desktop and a portrait phone, check the painted opening and the view after lowering the lure. Verify the weed and reef locations load their distinct paintings, the current light remains legible, and fish, line and controls stay usable. Check both images of every catchable species. Hook and land a painted fish, compare the mouth and lure, and open its catch card, My Lake and Day Recap on desktop and phone. Open the title from Play, verify it uses the homepage hero and choose Start. Confirm the name and actions fit beside the illustration. Enter one reef-edge hole and one deep-basin hole on Mille Lacs. Verify distinct art, the reachable jig and the single ice opening.

## Dependencies and sequencing

<!-- kal:section
Each change has a working starting point in the live game. The layout and the lettering share a screen, so their published build can be checked together. The drill and the reward can ship when their own checks pass. The scenery fix uses the original proof assets and the existing v55 fishing routes. The fish follow-up uses the existing registered atlas and full illustrations.
-->

Public game 1.0, site build v53, is the starting point. The four implementation slices can start independently once ticketed. Use the existing numbered release route. Joe requested that known fixes go live as soon as their focused checks pass. Confirm each change on the public site and link the release evidence from its issue. The underwater follow-up starts from v55 and has one repository ticket. The previous numbered release remains available for recovery. The fish artwork has its own implementation ticket against v56. The title avatar is a separate hot fix and can ship alongside the fish if both are ready. Give the basin its own issue. Publish it when its artwork passes its visual check.

## Out of Scope

<!-- kal:section
This boundary keeps the batch small. It covers the appearance of the drill and reward, plus the outing board, title-screen type and the background behind the live fishing line and the six playable species.
-->

New game modes, changes to drilling difficulty or coin payouts, and a redesign of the rest of Bryan’s site belong to separate requests. The lake change uses the existing game, its fish, tackle, camera controls and save rules.

## Outing artwork correction · December 1

<!-- kal:section
Joe’s first screenshot identifies the lure-holding sticker. The second shows a dark square around Marnie and brass studs pulled into long shapes in the corners. This revision follows each correction from the menu into the lesson and shop that the buttons open.
-->

The title screenshot shows v53. The v58 title already uses Bryan kneeling with a pike, while the outing header, Tutorial card and lesson still show the close-up. Remove that sticker from every current game placement. The full-body outing pose should show jigging in action. Use individually generated art for Campaign, Tutorial, Skills and Tackle shop. Keep any historical numbered release intact. At desktop, portrait-phone and short-landscape sizes, check the entire hero figure, distinct thumbnails, caption fit and corner fasteners. Confirm each choice opens its existing destination.

## Sled hero, Campaign map and device fit · December 1

<!-- kal:section
Joe recognized the trip he wanted in the v59 Campaign painting. Move that trip to the top of the board. A painted depth map on Campaign gives a preview of picking the next fishing hole. The player should feel inside the game on every subsequent screen, with room to reach the controls when the device turns sideways.
-->

Use the selected sled-to-tent painting in the hero, with enough of the composition to see the angler, loaded sled and destination. Campaign gets a separate illustrated chart carrying the silhouette from the existing playable Mille Lacs map. Keep the newly painted Tutorial, Tackle shop and Skills scenes and the chosen lettering. Size the title, outing selection, fishing field and main navigation to the current viewport. Secondary prompts may sit over the game. Check the normal route, resize an open game, and verify Exit restores the site.

## Fishing controls at the hole · December 1

<!-- kal:section
Once the line is in the water, you can see up to four controls along the bottom. In the reported build the tackle buttons got wider and taller on the iMac, but each lure picture stayed the same size. This fix makes the label and tackle art scale together, keeps Reel up and the selected lure recognizable, and puts information about the hole against a steady background.
-->

Joe's iMac photo shows the Campaign tray at depth in D2, with tiny painted lures and short labels placed toward the top of large buttons. Public v60 reproduces the disproportionate sizing at a 2560 × 1440 browser viewport. The photograph shows top alignment. The exact browser, zoom and CSS viewport in that photo are unknown. A submerged lure button measures 329 × 119 CSS pixels while the image measures 30 × 25. Lure art uses image markup that bypasses the icon alignment rule applied to Reel up. On a 320-pixel portrait viewport the label shrinks to 11.2 px. The Campaign, Practice and Tutorial trays share these styles. At short landscape sizes the rack needs to keep enough water in view for the current input.

- **F61-1 · Tackle tray.** Center and scale the painted lure, action icon and readable label as a unit. Keep a compact tray on wide screens, use the available width on small screens and account for safe insets. Keep the selected, unavailable and keyboard focus states recognizable. Give the goal, wallet, phase and hole readout a steady underlay where underwater scenery shows behind them. Keep gear selection and the existing fishing inputs.
- **T61-1 · Focused live check.** Open a Campaign hole through Play and lower the lure until Reel up appears. Inspect wide desktop, normal desktop, 320-pixel portrait and 720 × 320 landscape, including a viewport resize while playing. Use the actual buttons via click, touch and keyboard. Check all visible tray labels, at least 44 × 44 CSS-pixel primary targets on touch, no cut-off controls and enough open water above the tray. Run the same checks in solo Practice and spot-check the Tutorial action, pause and return to play.
- **Owner and release.** Kal owns the correction and the live check under Builder 8230-5058 and [issue #55](https://github.com/garbledhamster/fwbp.net/issues/55). Joe authorized publishing the focused fix after verification. Public v60 is the rollback reference. The three selected Roundtable rosters review the frozen v60 build for further gaps while the reported fix proceeds.

[Apple’s game interface guidance](https://developer.apple.com/design/human-interface-guidelines/designing-for-games) supports adapting controls to each input method and providing a stable contrast surface. [W3C target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) describes the minimum and spacing conditions. This game retains its existing 44-pixel touch target convention.

## Tutorial controls on small screens · December 1

<!-- kal:section
Watch the top of the tray as you rotate a small phone. In v60 the location and three buttons compete for one narrow row. That pushes part of Review sounds off the screen and cuts through its focus outline. The fix gives the location its own space and lets the three commands fit together underneath.
-->

- **F62-1 · Tutorial commands.** The Roundtable reproduced the original narrow Tutorial heading clipping Review sounds at 320 × 568 and overlapping Skip tutorial at 568 × 320. The browser still opened the sound lesson. Keep the entire buttons, text and focus outlines in the viewport for Menu, Skip tutorial and Review sounds. Give the readout its own line on narrow portrait or short landscape when these commands compete for width. Apply the same rule to Replay tutorial after a catch. Preserve visual and keyboard order and restore focus to Review sounds after the sound lesson.
- **T62-1 · Focused live check.** Open Tutorial with Bryan through Play at 320 × 568, rotate to 568 × 320 and exercise the same controls. Verify full labels and focus, at least 44 × 44 CSS-pixel targets, and an open play area. Open Review sounds with touch and keyboard, close it and check focus restoration. Use Skip tutorial to continue to the Campaign map. Confirm the shorter Campaign Move hole control stays inside its button at 568 × 320.
- **Owner and release.** Kal owns the fix under Builder 8230-5058 and [issue #56](https://github.com/garbledhamster/fwbp.net/issues/56). The v61 tray release is the immediate recovery point. [W3C reflow guidance](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) motivates the small-screen control check. [W3C modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) explains focus restoration.

## Responsive game gap review · December 1

<!-- kal:section
The review followed real actions in the three public modes. A tap can land inside a button whose picture still looks tiny. Test the picture and label separately from the hit area, and check what the player sees when the water changes or a phone turns.
-->

Joe selected independent reviewers and all three rosters. The three separate chats reviewed the same frozen [public v60](https://fwbp.net/v60/play/) with independent first contributions and a fact-checking seat. [Game UI and responsive layout](codex://threads/01a2334e-2c1f-7d80-865d-0ac967233f96) · [Mobile and accessibility](codex://threads/01a2334e-28c1-7230-806a-b5331a76a70d) · [Visual design and release verification](codex://threads/01a2334e-2f01-7ff3-a423-f38ba6b8fcb7).

| Confirmed finding | Disposition and acceptance evidence |
| --- | --- |
| Painted lures kept a fixed image size while buttons grew. | In [v61](https://fwbp.net/v61/play/), a 2560 × 1440 D2 lure button at depth went from 329 × 119 to 237 × 104, while the artwork widened from 30 to 56 CSS px. The centered label and tackle are easier to scan. Rechecked the four viewport sizes on v62. [#55](https://github.com/garbledhamster/fwbp.net/issues/55) |
| Campaign wallet and hole report, plus Practice XP, lost contrast over sampled artwork. | A single opaque backing serves the three game modes. At the live v62 entry, the current style pairs measured 10.08:1 for the wallet, 12.88:1 for the hole report, and 8.19:1 for Practice XP in Chromium and WebKit. [#55](https://github.com/garbledhamster/fwbp.net/issues/55) · [W3C contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) |
| Campaign Move hole extended beyond its button at 568 × 320. Portrait Tutorial clipped Review sounds by 2.47 px, and landscape could draw over Skip tutorial. | At the v62 entry, labels fit inside their own targets in portrait and short landscape. Opened Move hole into the map and Review sounds with touch and keyboard, closed the lesson and verified focus return. Used Skip tutorial to continue to Campaign. [#55](https://github.com/garbledhamster/fwbp.net/issues/55) · [#56](https://github.com/garbledhamster/fwbp.net/issues/56) |
| Previous stage and hit-area checks could pass with small pictures, unreadable metadata and a clipped focused command. | Added lure image size and centering to the existing Campaign tray check, plus a focused Tutorial command check at 320 × 568 and 568 × 320. Both regressions fail on frozen v60 and pass on the repaired build. |

The numbered releases are [v61 at ea324d1](https://github.com/garbledhamster/fwbp.net/actions/runs/46739518856) and [v62 at 4ade5ce](https://github.com/garbledhamster/fwbp.net/actions/runs/46739801431). [Public Play](https://fwbp.net/play/) served v62 at verification. Root and archived styles matched the released source. The checks used browser viewports, touch emulation and keyboard. They did not establish physical phone safe-area behavior or screen-reader coverage.

## Underwater motion, depth and equipped rig · December 1

<!-- kal:section
Joe likes following the lure down and wants the bottom view to keep the detail it has now. The fish behind the one you are pursuing should move through the water on their own. When you equip new tackle, look at the end of the line in the next Campaign outing. The visible hook, bait and line should match what you brought.
-->

Joe’s live-play feedback establishes three independently checkable corrections under Builder E088-D57F.

- **F63-1 · Background fish.** [#57](https://github.com/garbledhamster/fwbp.net/issues/57). The compact species paintings are placed as fixed decorations in the depth bands. Give them slow, staggered passes, small depth changes and turns. Keep them dimmer than the active fish and out of input and encounter rules. Honor reduced motion and pause.
- **F63-2 · Depth painting.** [#58](https://github.com/garbledhamster/fwbp.net/issues/58). In the v62 D2 phone run, the underwater portion changed from 541 to 1,512 CSS px high at a constant painted width of 487.5 px. At the bottom, the original 3:2 painting is drawn about 6.3 times taller than its natural height for that width. Keep the shore and lakebed at their painted aspect ratio and blend them into a water column that has room for the camera to descend. The existing Phaser camera already follows the rig. A bigger copy of the same painting would still stretch under the old rule. A purpose-painted taller habitat can be considered if any composition needs more distinct layers after this correction. Compare surface, midwater and deepest frames on portrait, desktop and short landscape. Keep the rim on the rig, the distinct habitat and light from the original assets, and a visible floor at the end of the descent.
- **F63-3 · Equipped rig.** [#59](https://github.com/garbledhamster/fwbp.net/issues/59). The SVG renders an outline lure and a generic bait mark while the Phaser renderer uses one line and hook appearance. Use the active outing’s starter, stronger or pro line, compatible painted hook or lure and carried bait. Reuse the shop’s painted jigs and hooks. Create a small single-waxworm sprite where the current image shows its tin. Standard Minnow and carried Live minnow must be visually distinguishable. Render starter tackle in Practice and preserve the existing rules that queued equipment applies on the next Campaign outing and specialty hooks apply to their matching lure.
- **Acceptance.** Enter the actual game, watch the background fish while holding the camera still, pause and check reduced motion. Capture a side-by-side depth sequence and confirm the water painting uses natural proportions, the fixed line origin remains registered and the lakebed stays visible. Compare starter and upgraded rigs, including waxworm Jig, live Minnow and Spoon. Verify the current and queued loadouts, the rig’s attachment through a fight, and the SVG fallback. Confirm each verified change through public Play. v62 is the recovery reference.

[MDN background sizing](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/background-size) explains preserving an image’s intrinsic proportions. [Phaser cameras](https://docs.phaser.io/phaser/concepts/cameras) explains moving a camera through separate world objects. [Reduced-motion media query](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion) informs the ambient motion check.

**Public verification.** [v63](https://fwbp.net/v63/play/) shipped at `35bb73e66b95919c06159b62988585a9799e2254` through the [Pages deployment](https://github.com/garbledhamster/fwbp.net/actions/runs/46742632588). The public Play path passed in Chromium at desktop and emulated portrait sizes. Background fish move with the camera held still, turn for the return pass and stop during Pause and reduced motion. D2 maintains the same painted scale settings at the surface, in midwater and at the deepest step. The basin, shallow shore, weed edge and deep reef retain their respective art at desktop, portrait and short landscape test sizes. The opening stayed within 1 CSS px of the rig on D2. Starter, stronger and Pro line colors and widths match the active snapshot. The compatible finesse, octopus and Pro hook paintings, single waxworm, colored Live minnow and stock Spoon read from the attached gear. Candidate checks covered Practice starter tackle, the shop, retreat of a hooked fish, attachment through rotation and a failed canvas load. The Builder underwater scene showcase keeps the visual record. Use the same three capture points when changing another habitat.

**Depth review decision.** Keep the current Phaser 4.2.1 camera and game rules. A larger copy with the same aspect ratio has more pixels but the old sizing still distorts it. New art can be composed as separate shore, underwater distance and foreground passes if a future lake needs more scenery between the surface and bed. Keep that decision with the evidence from the specific lake.

## Game layout, dialogue and settings · December 1

<!-- kal:section

This section turns the screenshot and Joe’s playthrough into screen roles. On the lake, look to the top left for the hole, to the top right for Menu and Move hole, beside Bryan for a short tip, and to the bottom for tackle and the numbers you use while fishing. On the map, the selected hole’s card belongs beside the map when there’s room, or directly below it in portrait.

Open Gear from the lake to see what is actually on the rod today. Open Settings from the outing board or Pause for sound and save options. Dev mode stays on until you start over. Starting over is the way to return to a clean game, and it asks for confirmation.

-->

**Feedback and purpose.** Joe’s v63 screenshot and playthrough show small controls against the large lake, utility buttons inside the fishing tray, a hard-to-find Back action, a Campaign map and inspector without a shared alignment, and Bryan’s text mixed into the HUD. The previous visual pass checked line, lure and scenery registration. It did not verify a consistent layout for commands, dialogue and navigation in every orientation.

**Requirements and acceptance**

1. **Layout and Back.** Use a consistent upper-left Back on primary menu destinations. On Campaign’s map, align the chart and hole inspector at the same top edge in landscape. Stack them in portrait with a fixed action dock. Button targets and their artwork scale substantially from normal desktop to large Mac CSS viewports. Verify at 320 × 568, 568 × 320, 1440 × 900 and 2560 × 1440 and after rotation while a screen is open.
2. **Fishing interface.** Anchor location and outing progress upper left and Menu, Move hole and Gear upper right. Keep the bottom dock for lure, reel and immediate state. Show wallet and icon-labeled skill ranks, with secondary hole observations in the location area. Keep Campaign, Tutorial, and Practice’s mode-specific actions available at the smallest size.
3. **Bryan.** Separate his portrait and illustrated speech bubble from the action dock. Show at most about 15 words per page and four rendered lines. Use a small continuation chevron with a still reduced-motion state. Allow touch/keyboard paging and keep the next action independent. Keep immediate hook or reel cues timely and audible where enabled.
4. **Equipment.** Gear opens directly from the lake and shows the current line, compatible hook, selected lure and bait alongside the existing owned inventory and next-Campaign loadout. Use normal Resume and focus restoration. Preserve current-outing equipment snapshots.
5. **Settings and Dev mode.** Settings is reachable from outings and Pause. Keep sound and ambience controls and the sound lesson under Settings. Confirm Start over before resetting local game progress and tutorial flags. Keep sound preferences. Joe chose the name Dev mode and confirmed that it cannot be turned off for the current save. Start over is the only way out. Include Instant catch after a bite, Easy reel, Faster reel, Hold to reel, Unlimited coins, and Unlock all gear. Apply the assists to Campaign. Keep Tutorial instruction and solo Practice rules intact. Never expose developer fixtures or publish any score from a Dev mode save. A fresh save restores normal rules. Leaderboards remain future work.
6. **Painted components.** Reuse the game’s generated frame art and painted lettering. Fit the frame with preserved corners. Use separately cropped generated material faces and real equipment sprites for tackle, including visible changes for Waxworm and Live Minnow. Give Menu, Move hole and Gear recognizable icons. Verify legibility, focus, selected state and touch. Keep the underlying control labels as real text.

**Implementation decisions.** Joe specified the functional destinations. The proposed default top-left Back and the compact two-area lake HUD apply across modes and keep the lake view open. Individual assists can be adjusted; the save remains in Dev mode even when all assists are off. Unlimited coins cover shop purchases, and Unlock all gear grants ownership so the player still gets to choose their loadout. In a Campaign already in progress, equipment changes still carry into the next outing. Shared layout primitives and breakpoint-specific reflow avoid a separate viewport renderer.

**Evidence and methods.** Use the real Play entry and existing modal and save paths. Test chart/inspector alignment, Back and focus, actual large-screen button dimensions, workflow rotation, dialogue pagination, current versus next tackle, the reset confirmation and the permanent cheat flag. CSS proportional sizing and native modal focus already fit the DOM interface. [Chrome layout guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/css/css-layout) · [Native dialog](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog).

**Implementation tickets.** [Layout and Back #60](https://github.com/garbledhamster/fwbp.net/issues/60) · [HUD #61](https://github.com/garbledhamster/fwbp.net/issues/61) · [Dialogue #62](https://github.com/garbledhamster/fwbp.net/issues/62) · [Gear #63](https://github.com/garbledhamster/fwbp.net/issues/63) · [Settings and Dev mode #64](https://github.com/garbledhamster/fwbp.net/issues/64) · [Control art #65](https://github.com/garbledhamster/fwbp.net/issues/65). Builder outcome E2C4-6288.

**v64 release.** [Deployment](https://github.com/garbledhamster/fwbp.net/actions/runs/46746607159) at `cb0a8c6d07bb3b760b99f3c8d5c293fd0f82fb9b`. Confirmed on the normal public route in Chromium with desktop and emulated touch sizes, plus WebKit touch. Instant catch, a held reel, unlocked gear, a zero-coin purchase under Unlimited coins, and the fresh-save confirmation were exercised. As specified, no public leaderboard was added.

## Gear legibility and visual hierarchy · December 1

<!-- kal:section

The active Gear panel should answer a player's first question at a glance. The art, role and readable item name belong together. The inventory and details use the same reading order. The separate loadout comparison tells you what will change next time.

The visual check compares whole screens with the same gear and viewport. A large hit target can still contain small lettering, so the check also measures the rendered artwork and type and looks at both together.

-->

**Owner correction GR-U1.** Joe marked five areas in the screenshots. Current-equipment icons and labels read too small, including the text under each icon. Panels look disconnected and disproportionate when seen together. He asked for a visual Roundtable using Visual Testing, Ask Edwards and Ask Schell, then for the site and game to be checked as a whole.

**Roundtable GR-R1.** Independent review mode from Joe’s preceding responsive Roundtable choice, with the three lenses named in his correction. The current chat facilitated shared hats using Ask de Bono with no vote. Three independently dispatched GPT-6.1 Terra High seats used Ask Edwards, Ask Schell, and Builder Debt & Fact-Checking with Visual Testing. This follow-up uses one panel. The owner’s marked crop, same-content live v64 captures and the deployed CSS are the evidence.

| ID | Lens | Opening, evidence, reaction, options, benefits and risks |
| --- | --- | --- |
| GR-F1 | Ask Edwards | The frames dominate. The markups show wide dark interiors with the thumbnail and two small text lines in a corner. The crop also jumps between the miniatures and a much larger selected spool. Put full-size art and a text group in one shared row, then align their framing. Portrait needs two columns or one where text requires it. Preserve the painted world, gold/green treatment, and high-confidence Outings layout. Check if enlarged art crowds labels and tap targets. |
| GR-F2 | Ask Schell | A player needs to identify today’s rig, inspect an alternative, understand when it applies and resume. Show which item is on the rig separately from which item is selected for inspection. Preserve the established next-outing behavior. Compare those actions across short landscape and portrait. A screenshot suggests confusion and cannot establish what a fresh player will actually do. |
| GR-F3 | Builder Debt & Fact-Checking · Visual Testing | v64 sets active art to a 26 px minimum and inventory labels/status to about 14/12 px. Previous checks measured outer button targets and confirmed actions. That let them pass without measuring actual readable contents. Audit the related shop tiles, application hotbar and map overlay. Use deterministic whole-screen captures at native viewport sizes and objective inside-the-frame checks, with reviewed side-by-sides in the project record. |

**Implementation and acceptance.** GR-D1 groups portrait and worn tackle artwork with a short role and prominent name, uses a two-by-two active rig layout when labels fit, and keeps the existing next-outing comparison closed by default. Gear and Shop share the new reading order and equipment details have a deliberate artwork/title group. GR-T1 checks actual art, role/item font sizes, alignment, long equipment names, current versus next states, focus and reachability. GR-D2 rebalances art inside the fishing hotbar, the utility icons, and supporting map hierarchy where the matched captures pinpoint the same problem. GR-T2 compares 320 × 568, 568 × 320, 1440 × 900 and 2560 × 1440, plus checks map actions and adjacent Outings/Settings in full frame. The main creator site is a boundary check. Avoid changes to mechanics or a general redesign. [Edwards’s source exercise](https://www.drawright.com/theory) · [Text resize guidance](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html).

**Player check GR-T3.** Identify what is on the line, inspect a different item, explain when it would apply, and return to fishing. The panel recommends this future uncoached test. The browser path can establish the labels and mechanics now.

**First votes.** Edwards, Schell and Visual Testing each supported a bounded correction. Their conditions were same-scale matched frames, clarity about now versus next, and measured art/type independent of hit targets. Varying the hierarchy across screens is intentional. The existing painted outline and authored artwork stay in use.

**Gap review GR-G1.** Switching from the two-pane to the single-pane view can hide the tile that held focus. Reconcile focus to the selected item title when a resize hides the grid. Test both directions with an item selected. The text-size check enlarges the root text at 320 px to exercise wrapping and internal scroll. Actual browser zoom and a fresh player each cover questions that the simulated conditions leave open. [W3C reflow guidance](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).

**Gap review GR-G2.** During Equip, Gear rebuilds the list and inspector. Read back which tackle is active and which is saved next, restore the focused item after Back, and keep status and return controls reachable. In short landscape the positioned assistive name for a Details action extended the dialog’s scroll area to 376 px inside its 320 px frame. Contain that text inside the scrolling inventory. Keep help tooltips in the visible viewport on the right-hand Gear sheet.

**Whole-frame check GR-G3.** Compare the same mode and content at each size. Include intact Outings and Settings, map and hotbar, plus the creator site boundary. Home, Videos, Field Notes, About and Merch opened with no horizontal document overflow at 320 and 1440 CSS px. The game work touches Gear, Shop, map and controls. The creator pages retain their existing composition.

**Closing Blue.** Edwards approved the bounded correction once the short-landscape capture and label/scroll checks pass. Schell voted yes subject to real inspect/equip/return and resize-focus checks, with human play evidence still open. The Visual Testing and Builder checker matched both sets of requirements to GR-D1 and GR-D2 and supported release after the focused checks pass, with actual zoom distinguished from a text-scale simulation. No owner approval was inferred from a vote. Links [Gear and Shop #66](https://github.com/garbledhamster/fwbp.net/issues/66) · [Map and fishing controls #67](https://github.com/garbledhamster/fwbp.net/issues/67).

**v65 release.** [Deployment](https://github.com/garbledhamster/fwbp.net/actions/runs/46748353898) at `aa3ad966f3937e541bcec076b2c05b85d9ece541`. Matched live shots at 2560 × 1440, 1440 × 900, 320 × 568 and 568 × 320 confirmed art and label grouping and Gear inventory visible alongside the rig in short landscape. The same visual guard failed on v64 with a 36 px live desktop icon box, 14.7 px item text and a label below the art. Public Chromium verified Gear scroll, Details, Equip, focus across rotation, 200% root-text reflow and the prior Settings release checks. Public WebKit touched the Settings, map rotation, drill and Gear route. The 78 rule and utility tests passed. Native hardware and an uncoached fresh player were outside this pass.

## Working augers and drilling practice · December 1

<!-- kal:section
Joe pictured the auger dipping on each tap, rising when he lets go, and bearing down when he holds. Think of one hole as three short passes. Clear loose ice with taps, then lean in until the pressure gauge fills. The painted auger keeps cutting farther into the same foreground ice.

A player gets more holes per day by drilling. To cut a new hole faster, equip a faster auger. The shop and the ice show the same tool. Open holes still take you straight to fishing.
-->

Joe requested a generated ice auger with a normalized rotation sprite sheet, visible cutting depth, and a short tap–hold rhythm. He wants drilling practice to increase the number of holes an angler can drill. Buying a faster auger reduces the work per hole. The interaction should stay under ten seconds.

- Show three passes, with a small run of clearing taps and a pressure hold per pass. Press lowers the equipped auger and release raises it. A pressure gauge fills during a hold, and each pass advances permanent depth. The generated foreground covers the bit as it cuts. Wet ice at breakthrough signals a usable hole.
- Start the active round with the first press and bound it at nine seconds. A player who is still working at the limit gets help opening the hole. An unfinished round with no recent input returns to ready. Keep Skip drilling available and allow leaving for the map without opening a hole. Three finished pressure passes earn practice. Skip and assisted completion open the same kind of hole and spend a slot without awarding practice.
- Give existing and new saves a hand auger. Tackle Shop offers a Cordless auger and a Brushless auger as progressively faster tools. An equipped auger applies to the next new hole, even in a day that has already started. Keep the active rod and line contracts for fishing.
- Record one practice credit for each newly opened hole manually drilled through all three passes, in the same save transaction as the hole. Show milestones for 3, 8 and 16 holes, with up to five holes per day from the following day. Respect already-open holes and saved daily limits. Preserve legacy drilling credit that already conferred extra slots.
The generated auger source uses four rotation columns and three equipment rows. The [sprite packer](../../../tools/pack-auger-sprites.py) aligns each frame around the cutter and exports the strips, shop thumbnails, foreground ice and equipment textures.

Implementation tickets [#68 · drilling and animation](https://github.com/garbledhamster/fwbp.net/issues/68) and [#69 · auger upgrades and capacity](https://github.com/garbledhamster/fwbp.net/issues/69).

- Test Campaign through the regular game entry. Verify tap and release, pressure and depth, timing, phone and keyboard input, reduced motion, Skip, Back, reload, looking up an old hole, and using the purchased auger. Compare the whole drilling scene at portrait, landscape and desktop.

**v66 release.** The [numbered build](https://fwbp.net/v66/play/) was published at `75e598a6ee2fff15189ae1914271f9e7313df47f`. The normal public Play route in Chromium verified touch holds, cancellation, both shop upgrades, three full drills earning the next day’s extra slot, saved reload, and one credit for two concurrent claims. WebKit at an iPhone viewport completed the hand-auger path in 3.1 seconds. Root and archived runtime and sprite bytes matched the release. The 81 unit tests passed. [Pages deployment](https://github.com/garbledhamster/fwbp.net/actions/runs/46780633895).

## Remove Skip from the drilling dialog · December 1

<!-- kal:section
Choose Campaign and select a new spot. Work the auger with taps and pressure holds. The drilling screen has one main action and a route back to the map. Returning to a hole you already opened still takes you straight to fishing.
-->

Joe asked to remove **Skip drilling** and said the current press and hold, cut depth, and pressure should stay. This supersedes the Skip control in the v66 drilling section. Keep touch and keyboard operation, Back to map, existing-hole revisits, nine-second deadline help and the current practice-credit rules. The assist can still open a hole if the player remains active at the deadline. Only completing all three passes earns practice.

**Implementation [#70](https://github.com/garbledhamster/fwbp.net/issues/70).** From public Play, open a new Campaign hole. The drill dialog has no Skip button or handler, and the remaining action spans the console width beneath both gauges at portrait and short-landscape sizes. Back spends no hole. Finish using tap and hold, earn one practice credit, and revisit without drilling again. Use a separate case to verify deadline help still opens the hole without awarding practice.

## Make the auger feel like it bites · Roundtable

<!-- kal:section
Think about the last pressure hold. The gauge fills, the ice gives, and your line can go down. The Roundtable would make that moment easier to feel, beginning with the exact instant you press. It would compare two versions of the same hole before adding a timing rule.
-->

### Problem Statement

Joe said, “i like the press and hold for cut depth and pressure, but it doesn't feel actio packed”. He asked for an agent Roundtable and specifically requested Ask Schell. The existing drill moves and sprays chips while pressed, but we have no player evidence yet about which feedback is missed or why it feels flat.

### Solution

**P1 · Recommended for a prototype.** Make the bit visibly bite on press. Give each clearing tap a quick chip kick at the hole. As pressure builds, show stronger resistance on the ice and optionally add a cutting sound that respects the game’s sound setting. Make the final breakthrough visibly distinct from an ordinary pass. Preserve the current inputs, hold times, auger benefits and nine-second limit. At reduced motion use distinct engaged and breakthrough poses. With sound off, pressure and success are still readable in the scene.

**P2 · Secondary adjustment.** If an A/B shows players miss the payoff before the screen switches, begin it earlier or carry a short cue into the transition. Compare the current 220 ms exit before extending the handoff to fishing. A closer framing can also help if players keep watching the console and miss what happens at the hole.

**P3 · Later experiment.** Consider a wide pressure sweet spot with an optional reward and forgiving recovery if players want more timing skill after trying P1. Random hazards, combos and changes to deadline help require their own design decision.

### User Stories

1. **DR-RT-S1 · Proposed.** When tapping and holding the auger, I can see it contact the ice and feel each action change the cut. See P1 and test T1.
2. **DR-RT-S2 · Proposed.** When the cut breaks through, I can tell the ice gave way even on a short brushless hold, with sound off or reduced motion active. See P1, P2 and tests T1–T2.

### Implementation Decisions

- **D1 · Confirmed.** Joe approved removing the explicit Skip control and keeping press-and-hold pressure and depth. The hot fix retains the nine-second help, which can open the hole and does not grant practice, even with no completed passes. See implementation [#70](https://github.com/garbledhamster/fwbp.net/issues/70).
- **D2 · Recommended.** Prototype feedback driven by the existing gauge. Stronger visual or audio resistance changes what players perceive and leaves the actual pressure durations and outcomes intact.
- **D3 · Open.** Would a forgiving sweet spot make repeated holes more interesting? The seats abstained from choosing a timing rule without a first comparison. Joe has requested brainstorming and has not approved a new rule.

### Testing Decisions

- **T1 · Proposed A/B.** Start with the same save, new hole and equipped auger. Reset to that saved setup before each trial. Have players drill three times in each build, alternating which build comes first. Ask which felt more engaging and what action caused the breakthrough. Record time to fishing, missed or repeated inputs, whether the final cue was noticed, and how often assistance fired. Revise the feedback if players miss the cue or the new build makes inputs less clear.
- **T2 · Proposed control check.** Repeat with brushless, touch and keyboard, then check mute, reduced motion and assistive activation. Preserve normal completion and save retries so the prototype cannot spend an extra slot or award an extra credit.

### Out of Scope

The v67 hot fix covers the requested control removal and the resulting layout. At v67, P1, P2 and P3 were design proposals. The approved build and its evidence follow.

### Further Notes

**Setup.** Brainstorm on the v66 drilling feel, alongside an independently authorized control fix. Joe selected independent agents by asking for agents and named Schell. The facilitator filled the other two seats with input and feedback plus Builder Debt & Fact-Checking. Three native GPT-6.1 Terra High voting seats. The main assistant used Ask de Bono as the non-voting facilitator. No separate chats were opened.

| Seat | Independent contribution and source | Closing vote |
| --- | --- | --- |
| Ask Schell | “I’m muscling through ice and suddenly break through.” Observed the existing tap/hold passes and proposed bite/pressure/breakthrough first, rhythmic clearing second, and a forgiving pressure window third. The checklist-tap diagnosis is a hypothesis. | D1 yes, P1–P2 yes as feedback, P3 defer. The quick exit deserves a comparison before adding delay. |
| Input and audiovisual feedback | Measured source holds of 440/560/660 ms before auger scaling and a 220 ms progression to exit. Reported the scene reads calm and distant. Proposed immediate contact, per-tap chips, distinct pass payoff, then optional closer framing. | D1 yes, P1–P2 yes as feedback, P3 defer. The first check is the same finger or key producing a visible engaged pose, with static alternatives in reduced motion. |
| Builder Debt & Fact-Checking | Traced deadline help, automatic finish, new-hole-only credit and revisit behavior in `drilling.mjs`, `drilling-dialog.mjs` and `profile.mjs`. Warned that current help can open a hole without a completed pass and that mandatory precision can create an access burden. Ranked visible resistance and payoff ahead of timing and scoring. | D1 yes, P1–P2 yes with unchanged durations and outcomes, P3 defer. Assistance and credit need explicit disclosure. |

**Closing Blue.** The challenge about short brushless holds (238–356 ms) and the 220 ms exit shaped T1/P2. The challenge about “pressure-linked resistance” clarified D2 as presentation and kept the rules intact. The release and all three proposal dispositions were voted on. The unresolved question after the prototype is whether players want a timing decision or whether clearer feedback is enough. The current evidence is Joe’s report and the source. No first-player result was inferred.

## Make the auger bite · Approved build

<!-- kal:section
On each tap the bit bites into the ice and sends a quick arc of chips out of the hole. Hold through rising pressure and the auger strains against the ice. On the final pass the bit plunges into open water and the splash has time to register before fishing begins.
-->

Joe replied “I like it” and asked to build the Roundtable’s feedback-first recommendation with Deep Thinking and the existing Roundtable. This approval covers immediate contact, a fresh burst for each clearing tap, pressure-driven strain, and a distinct final breakthrough. Pressure timing, auger speed, assistance, daily allowance and practice awards use the current rules.

- **B1 · Tap and hold.** The auger begins a short 36 ms contact movement as soon as the press registers. The clearing stroke sends chips out from the cutter on valid release. Pressure changes the hold pose and visible stress around the hole. Taps and holds use short effects through the existing Game sound control.
- **B2 · Breakthrough.** A manual cut punches through into exposed water with a single larger splash and a brief cue. Give the result 420 ms before the normal save and transition so it also reads on the fastest auger. At the nine-second active deadline, assistance still shows the light wet opening and “Ice cleared with help” on the existing 220 ms handoff. First input to the automatic save callback stays under ten seconds in a normal foreground run. Save latency is checked separately.
- **B3 · Accessible cues.** With sound off, the contact, pressure state and open hole remain visible. Under reduced motion the auger has distinct immediate poses and a visible open hole, without shake or moving particles. Canceled or interrupted input stops active feedback without opening a new hole or awarding practice.

**Build checks · [#71](https://github.com/garbledhamster/fwbp.net/issues/71).** Run the same hole and auger through the live tap, half-hold, full hold and breakthrough. Check a canceled press, repeat input, release after a completed hold, assistance, Back, touch, keyboard and assistive activation. Check compact portrait and landscape, mute and audio unavailable, OS and in-game reduced motion, and saved credit without duplicates. Verify the splash is visible before automatic entry and the sound can stop on short release and close. Compare the prior build and the new one with an actual player as a separate follow-up.

**Roundtable.** Reused independent Ask Schell, Input and Audiovisual Feedback, and Builder Debt & Fact-Checking seats with the non-voting Ask de Bono facilitator. Deep Thinking considered state-driven one-shots and bounded pose changes, a continuous motor and particle loop, and prerecorded sounds or a new pressure mechanic. The approved state-driven approach reuses the native dialog, portrait/landscape layouts and existing Game sound. The other approaches would add audio lifecycle, asset or timing complexity. Schell flagged the previous short payoff and the need for persistent contact on hold. Feedback flagged stale unlock and one-shot interruptions. Debt flagged counting a canceled press, midpoint audio duplication and foreground timing. Their independent notes and closing votes inform B1–B3.

**v68 release.** [Game 1.0 v68](https://fwbp.net/v68/play/) went live at `828686834a4786ba43525d55c7fea98291e32602`. The public Chromium route passed repeat chip bursts, canceled input, early audio stop, the visible 420 ms payoff, both phone orientations, Game sound off, reduced motion, assistance, saved credit and reload. An iPhone-sized WebKit run with Web Audio unavailable reached fishing in 3.36 seconds. 81 rule tests and the tutorial sound regression passed. Root and numbered runtime and CSS matched. The matched human playtest remains open. [Pages deployment](https://github.com/garbledhamster/fwbp.net/actions/runs/46802460235).

## Game loading and lettering · December 3

<!-- kal:section
Tap Play. Bryan shows three short tips in a callout beside his close-up portrait. A jig bobs on its line while the game refreshes its artwork, lettering and runtime. You see each tip for just over three seconds. When the files finish early, the bar fills over the time left for reading. If something fails, try again or go back to Bryan’s site. The return and settings buttons should look like they belong on the same outing board as Campaign and Tutorial.
-->

Joe asked for a proper game loading screen and called out the regular font on “Back to the site.” He asked for loading on every entry, about ten seconds each time, and three one-line tips with Bryan’s avatar, each given 3.25 seconds. [Owner feedback](codex://threads/01a23894-c1be-73a2-a63f-159e8fe89024). The loading screen uses the existing Mille Lacs art, displays completed game assets, and refreshes the game files on every entry. The browser fetches the current build and refreshes the game file cache while retaining the player’s settings and saves. After 9.75 seconds the title opens when the runtime, fonts, map, scenery, fish, tackle and interface artwork are ready. If files take longer, the final tip stays visible. YouTube loads when a player opens a video. Failed loads offer Retry and a return to the site. [Loading #85](https://github.com/garbledhamster/fwbp.net/issues/85).

Use Carter One for game controls on the painted surfaces, and keep Barlow Condensed for supporting labels. Verify font delivery and that the full labels fit at 320 px, in landscape and on desktop. Check that the loading screen keeps Start out of reach until the assets finish, that retry still works after a failed image, and that the homepage, ice-hole entry and numbered Play link open the same game. [Lettering #84](https://github.com/garbledhamster/fwbp.net/issues/84).

Joe’s follow-up after trying v71 asks for a larger and more obvious tip callout, a sharper Bryan portrait, a smooth fill after the assets finish, and a small hook and jig that moves up and down while the game loads. Keep all three tips on one line at 320 px and preserve the 3.25-second cadence. Use the existing close-up portrait and tackle-shop jig. Keep the jig still under reduced motion and after an error. Drive the bar from asset progress during loading, and when all assets and the runtime are ready, fill from the current value to full at a steady rate over the remaining wait. If loading outlasts the tips or fails, the game still waits for a successful load. Check Play and retry on both engines, including portrait phone and short landscape. [Loading polish #86](https://github.com/garbledhamster/fwbp.net/issues/86).

## Keep the game on screen · December 3

<!-- kal:section
When you choose Campaign, the game may need a moment to read your saved day and open the map. The lake stays on screen while you wait. Use Escape to go back within the menus or to pause Campaign and Practice. Choose Exit Game, Back to the site or End game to return to Bryan’s site. Refreshing the browser also takes you back.
-->

Joe saw the website during game scene changes. He wants the game to replace the website until he ends the session or refreshes. Use a game background from the existing Mille Lacs art between screens. Keep website navigation hidden and out of the focus order from the loader through menus, map, fishing and recap. The ice-hole descent leads into this session from the website.

Escape goes back within game menus or pauses Campaign, Tutorial and Practice. If Ranked is available, its existing exit moves to the game title. The title and outing picker stay open until an explicit action. Leaving an outing returns to the game. The title’s Exit Game, the menu’s Back to the site and Pause’s End game return to the website. End game during an outing saves its clock and keeps the Campaign day. A failed save leaves Pause open for retry. End day still opens Day Recap. Consume the direct Play intent when the game opens so a standard refresh returns to the site. Restore the launch control and scroll position after an explicit exit.

**Build checks.** Hold a Campaign save read while opening the map and verify that the website stays hidden. Check Escape, starting and leaving an outing, End game, refresh, direct and numbered Play, and the normal ice-hole route. Check both desktop keyboard and phone. [Game session #87](https://github.com/garbledhamster/fwbp.net/issues/87).

## Ice hole in the catch reveal · December 3

<!-- kal:section
Land a Campaign fish. It rises through a drilled opening with dark water, textured ice, and a chipped lip. The opening reads as an eight-inch auger hole beside the measured fish. The fish and line move as before. The saved fish label and Continue still lead to the catch card.
-->

Joe likes the fish-rising animation and asked for a better image of the hole. Replace the flat rings with a close-up of a real drilled ice opening. Show the near lip in front of the rising fish until it clears the ice. Keep the current fish, line movement, reduced-motion pose, timing, and Continue behavior. Preload the new art with the game files so it is ready before the first catch.

Joe liked the new artwork and asked for a realistic hole size. Use an eight-inch auger as the visual reference and scale the opening against the length shown on the saved catch. The game uses a fixed reference diameter for this display. The near lip hides the fish below the ice as it rises. [Hole scale #89](https://github.com/garbledhamster/fwbp.net/issues/89) · [StrikeMaster auger sizes](https://www.rapala.com/us_en/mora).

**Build checks.** Land the first Campaign perch through the normal game controls. Check the moving reveal on desktop, the reduced-motion pose at phone width, and the saved fish details and catch card that follow. Verify the same art in current and numbered Play. [Catch-reveal art #88](https://github.com/garbledhamster/fwbp.net/issues/88).

## Practice uses the Campaign fight · December 3

<!-- kal:section
Open Practice, lower your jig and wait for the same hook cue you see in Campaign. The same Reel action shows whether you brought in line, held steady or lost ground. Use Practice to repeat the encounter before an outing. The separate sound lesson still teaches its own controls and says which exercise you are playing.
-->

Joe reported that Practice does not match the real game and asked for it and the remaining gameplay work to be implemented with delegated review and live verification. [Owner direction](codex://threads/01a23894-c1be-73a2-a63f-159e8fe89024). [Catch-flow issue #38](https://github.com/garbledhamster/fwbp.net/issues/38) owns Practice parity and the eventual shared lesson.

- **P1 · Same fight.** Practice uses the live Campaign hook and fight rules, feedback, visible buttons and inputs. Use the currently published Campaign fight as the reference. Keep a dedicated sound exercise available with accurate labels. The separate fight comparison still owns changes to the Campaign fight itself.
- **P2 · Repeat without a Campaign cost.** Start Practice directly from the existing menu. Keep Practice catches, reset and retry separate from Campaign's day clock, hole budgets, wallet, goal XP and quest rewards. Preserve existing saves and make resulting Practice progress clear.
- **P3 · Transfer check.** Follow a matched encounter from first jig to hook, Hold/Slip, Reel, landing and retry in the two modes. On a phone and desktop, the main action and feedback must transfer without switching to Loosen or manual Pull up. Exercise keyboard/touch, reduced motion, sound off, missed hooks, retry and existing save continuity. Keep the previous numbered v75 release available for recovery.

## Targeted Solo Practice · December 3

<!-- kal:section
Open Tutorial, choose Practice and select a painted fish. In the hole, change the lure while it is underwater and try the line, hooks and bait you already own. Land the fish or try again. Everything you do here stays in this practice session.
-->

Joe clarified that players should choose the fish they want to catch from Tutorial → Practice. His follow-up replaces the earlier Practice catch and skill credit. [Owner direction](codex://threads/01a23894-c1be-73a2-a63f-159e8fe89024) · [Implementation #94](https://github.com/garbledhamster/fwbp.net/issues/94).

- **Fish picker.** Use the six existing painted fish and their real names. A fish button opens the practice hole with that species. Back and Escape return to Tutorial, and a Change fish control is available while practicing.
- **Owned tackle.** Begin with the player's equipped line and hook, the basic lures and any bought bait. Let players change lures underwater between bites. Gear offers only their owned line, hook and bait choices. Gear changes stay in Practice.
- **No progress credit.** Use Campaign's bite and reel behavior and the existing landing animation. No practice catch writes a collection record, points, XP, rewards or other progress. Repeat the selected species with the current practice rig. Preserve older saved catches and leave Campaign and the sound lesson available.
- **Check.** Enter through Play and follow the picker, lure swap underwater, gear swap, hook, landing, retry and Change fish. Confirm the selected species and compare the full saved profile before and after. Check on a desktop with keyboard and a narrow phone with touch. The v78 archive is the rollback anchor.

## Practice from the Campaign map · December 3

<!-- kal:section
From the map, open Practice to try a fish without using anything from your day. Back returns to the same map spot. If you start practicing, Leave outing brings you back to the saved day.
-->

Joe asked to make Practice available from the Campaign map. [Owner direction](codex://threads/01a23894-c1be-73a2-a63f-159e8fe89024) · [Implementation #95](https://github.com/garbledhamster/fwbp.net/issues/95).

Put Practice in the map header and open the existing fish picker. Back and Escape keep the map’s selection and restore focus. If an active Campaign outing is open, save its paused clock before leaving it. Practice spends no fishing attempts or drilling slots. Leaving Practice returns to the same spot and saved day. Verify the opening map and a played outing, including narrow touch and keyboard.

## Practice from the Tackle Shop · December 3

<!-- kal:section
Buy tackle from Marnie and open Practice to try it. The fish picker can take you back to the item you were looking at. After practicing, return to the shop with your purchase intact.
-->

Add Practice to the shop header and reuse the six-fish picker. Back and Escape return to the shop. After Practice, load the latest saved inventory and reopen the same item and pane. Bought items can be tried immediately. Temporary tackle changes and Practice catches leave saves alone. If a player arrived from a paused Campaign fight, confirm before leaving the committed attempt. Save the paused day and return to the Campaign map when they leave the reopened shop. [Owner direction](codex://threads/01a23894-c1be-73a2-a63f-159e8fe89024) · [Implementation #96](https://github.com/garbledhamster/fwbp.net/issues/96).

## Campaign map, shop and Practice · December 3

<!-- kal:section
Pick a spot on the Campaign map, visit Marnie’s, and try your new gear in Practice. Return to the same shop item and then the same spot on the map. The Campaign day stays paused through the detour.
-->

Joe asked to integrate the map, shop and Practice. Add Marnie’s Tackle Shop to the Campaign map beside Practice and Ask Bryan. Shopping preserves the selected spot and Campaign day. Back to map restores focus to the shop shortcut. Going through Practice returns to the same shop item and then the same saved map. Verify a real practice catch, intentional gear purchase and equip, the full saved profile, and the remaining attempt and drill counts through one normal Play journey. [Owner direction](codex://threads/01a23894-c1be-73a2-a63f-159e8fe89024) · [Implementation #97](https://github.com/garbledhamster/fwbp.net/issues/97).

## Next Campaign systems · December 3

<!-- kal:section
Return to the Campaign map on a new day. A visiting angler may be working a promising hole. Their card suggests another one worth trying. Once you drill a hole, follow an available lead, use any scouting tools you've earned, and decide to fish or move. Each piece can be tested on its own and then as one outing.
-->

Use the Builder guest-anglers proposal and the eleven-item Rival and Scouting proof addendum as source material. The lead owns integration and the Pages release. Practice parity was verified live in [v76](https://fwbp.net/v76/play/). The later Campaign systems ran in a private candidate through rule, visual, save and ordinary Play checks. Joe selected the original visiting angler for this release. [Owner selection](codex://threads/01a23894-c1be-73a2-a63f-159e8fe89024). Use the v76 game archive for rollback.

| Slice | Initial route and acceptance | Integration dependency |
| --- | --- | --- |
| [Visiting anglers #90](https://github.com/garbledhamster/fwbp.net/issues/90) | From a saved Campaign day, try a promising occupied hole with pointer and keyboard, read its card and choose an alternative. Reload and open a second tab. A change of day can change occupation. Existing drilled holes, eligible alternatives and attempt counts are protected. | One original visitor may claim a stronger hole on a new day once you have the permit and have drilled twice. Both starter spots stay open. Named creators belong to a later release. |
| [Daily lead and catch quest #92](https://github.com/garbledhamster/fwbp.net/issues/92) | Read a concise clue and a Daily Perch target, choose sensible water, land the target and earn one reward. Repeat after reload, failed write and day change. | Keep the existing two-perch, 15-coin quest with one receipt shared by the Campaign map and My Lake. |
| [Fish finder and underwater camera #91](https://github.com/garbledhamster/fwbp.net/issues/91) | Buy earned gear, drill before inspection, see consistent live returns and fish in the two views, then fish the hole or move. Cover an empty hole, a three-fish hole and a guest-occupied hole. Verify persistence and no accidental attempt charge. | At Marnie’s, the finder costs 25 coins at Level 2 and the camera costs 80 coins at Level 4. Equipment stays in its own slots. |
| Remaining catch flow | Compare the three private fights, follow a first Campaign setback, verify the matching Tutorial and complete saves and rollout. | Shared lesson uses the selected rules. Changed legacy discovery, durable departures and older-closed-day reward attribution have separate owner decisions. |

The v77 root passed the Campaign journey. The v77 numbered snapshot omitted three Campaign files from the release allowlist. Add the visiting-angler module, scouting module and scouting style to the existing packaging route. Rebuild as a new numbered snapshot, then check the files and play through the numbered entry. [Packaging #93](https://github.com/garbledhamster/fwbp.net/issues/93).

## Restore the lake after drilling · December 22

<!-- kal:section
A hot fix describes the failure a player can see and the checks needed before release. Here, the controls remain visible but black water can hide the fish after drilling. The fix keeps the line canvas transparent and offers Restore lake in Pause so the player can continue if the rendering layer fails.
-->

Joe reported black water and hidden fish after drilling while the interface remains visible. [Source chat](codex://threads/01a29e5f-a441-74b1-af9c-ee2b5716784f) · [Issue #130](https://github.com/garbledhamster/fwbp.net/issues/130). Starting from public v103, retain existing saves and the v103 release. Use a fresh transparent canvas for the Campaign line and provide Restore lake in Pause, falling back to the existing line without ending the outing.

**Checks.** Enter Campaign through Play, drill and fish with scenery, fish, line and controls visible. Check the finder-to-fishing transition at C5 at night on desktop and phone; exercise Restore lake and verify the line and controls remain usable. Check the current and new numbered release and confirm v103 remains available.

## Collect coins on the catch screen · December 23

<!-- kal:section
Say you land a perch and its catch screen offers 42 coins. You can collect the 42 coins there and see the receipt without leaving the fish. If you keep fishing, My Lake still has the reward the next time you open the perch.
-->

[Issue #181](https://github.com/garbledhamster/fwbp.net/issues/181). A saved Campaign catch with unpaid coins shows a **Collect Coins** action beside the reward amount. Collect the exact catch's coins using the same saved reward as Day Recap and My Lake. Show a collected receipt after a confirmed save, and keep the action available after a failed save. Leaving the screen without collecting keeps the coins available in My Lake, including after reload. Subsequent claims of the same reward do not add coins again. Practice and Tutorial follow their existing reward rules.

Verify both paths through actual game controls. On desktop and phone, check that the amount and action are legible, the action works by touch or keyboard, and the next outing action and My Lake remain reachable. Check reload, repeated activation, and that collecting one catch leaves any other unpaid catch available.

## Changelog comparisons and controls · December 23

<!-- kal:section
When a release changes what you see, open its Changelog entry and look at the same spot before and after. Short callouts tell you where to look. The pictures can sit next to one another on a wide screen and reflow on a phone while each stays available to enlarge.
-->

For each user-visible change going forward, publish matching **Before** and **After** game captures with short callouts identifying what changed. Show the pair side by side where the layout fits, in the same reading order at narrow widths. Preserve one-picture and multi-picture entries and allow either picture to enlarge.

Make the picture picker and build controls fully visible and usable across desktop, portrait, short landscape and enlarged text. Keep all labels, focus, and controls reachable. In the live game, remove the blue focus and selection highlights shown around the catch title and elsewhere in the game interface. Keep keyboard focus visible in the game's warm palette and keep programmatic focus on the title for reading. Replace current Changelog images that visibly contain the reported catch-title outline with fresh captures from their respective builds. Preserve numbered releases and record capture provenance.

Verify the current release comparison, both picture viewer return paths, fast build switching, legacy picker controls, desktop and phone layouts, and the normal catch journey with keyboard and touch.

## Further Notes

<!-- kal:section
This is the maintained record for the next hot fixes. Add later feedback to the affected story, keep mockup alternatives visible, and tie the actual live change to its repository ticket.
-->

Joe reported these four changes on December 1, 2026. The opening comparison uses the existing Campaign, Tutorial and Tackle Shop art. Exact ticket and release links are recorded below as work lands. Joe’s follow-up asked where the generated underwater backgrounds went. The original field-art showcase in Builder Edition 03 identifies the dawn cutaway, outside weed edge, deep reef and daylight grades. Joe then asked to restore the better fishing sprites. The November 14 sprite review and Edition 03 fish-pair showcase identify six paired illustrations, with compact artwork registered to the existing game mouths. Joe’s December 1 title screenshot shows build v53. The close-up also appears in v56. The homepage hero already provides the requested fishing action pose. Joe also asked for each lake and area to have its own designed image. Version 1 has one playable lake. The [Minnesota DNR Mille Lacs habitat report](https://files.dnr.state.mn.us/natural_resources/water/lakes/vegetation_reports/mille-lacs-lake-aquatic-plant-report.pdf#page=9) informed the basin painting.

| Live change | Implementation ticket | Numbered release |
| --- | --- | --- |
| Full-screen outing board | [#42](https://github.com/garbledhamster/fwbp.net/issues/42) | [v54](https://fwbp.net/v54/play/) |
| Painted captions and main-screen buttons | [#43](https://github.com/garbledhamster/fwbp.net/issues/43) | [v54](https://fwbp.net/v54/play/) |
| Auger, fixed ice and shavings | [#44](https://github.com/garbledhamster/fwbp.net/issues/44) | [v54](https://fwbp.net/v54/play/) |
| Available and collected rewards | [#45](https://github.com/garbledhamster/fwbp.net/issues/45) | [v55](https://fwbp.net/v55/play/) |
| Painted shore, weed edge and rocky reef in play | [#46](https://github.com/garbledhamster/fwbp.net/issues/46) | [v56](https://fwbp.net/v56/play/) |
| Six painted fish in play and saved records | [#47](https://github.com/garbledhamster/fwbp.net/issues/47) | [v57](https://fwbp.net/v57/play/) |
| Homepage fishing avatar on the title | [#48](https://github.com/garbledhamster/fwbp.net/issues/48) | [v57](https://fwbp.net/v57/play/) |
| Distinct deep-basin artwork | [#49](https://github.com/garbledhamster/fwbp.net/issues/49) | [v58](https://fwbp.net/v58/play/) |
| Full-body Bryan and sticker removal | [#50](https://github.com/garbledhamster/fwbp.net/issues/50) | [v59](https://fwbp.net/v59/play/) |
| Campaign, Tutorial, Tackle shop and Skills paintings | [#51](https://github.com/garbledhamster/fwbp.net/issues/51) | [v59](https://fwbp.net/v59/play/) |
| Proportional brass studs | [#52](https://github.com/garbledhamster/fwbp.net/issues/52) | [v59](https://fwbp.net/v59/play/) |
| The sled hero and painted Campaign chart | [#53](https://github.com/garbledhamster/fwbp.net/issues/53) | [v60](https://fwbp.net/v60/play/) |
| Full-device game stage | [#54](https://github.com/garbledhamster/fwbp.net/issues/54) | [v60](https://fwbp.net/v60/play/) |
| Scaled tackle and readable game status | [#55](https://github.com/garbledhamster/fwbp.net/issues/55) | [v61](https://fwbp.net/v61/play/) |
| Tutorial controls and focus at narrow sizes | [#56](https://github.com/garbledhamster/fwbp.net/issues/56) | [v62](https://fwbp.net/v62/play/) |
| Ambient fish motion | [#57](https://github.com/garbledhamster/fwbp.net/issues/57) | [v63](https://fwbp.net/v63/play/) |
| Proportional shore and lakebed artwork | [#58](https://github.com/garbledhamster/fwbp.net/issues/58) | [v63](https://fwbp.net/v63/play/) |
| Visible equipped line, hook and bait | [#59](https://github.com/garbledhamster/fwbp.net/issues/59) | [v63](https://fwbp.net/v63/play/) |

The v56 scene restored the original Edition 03 field paintings. Bryan’s lesson and the shallow E4 pocket use the dawn shore, A3 uses the outside weed edge, and that release used the reef painting throughout the Deep Reef permit area. Solo Practice starts on the daylight shore. The existing clock supplies dusk and night. The ice opening stays registered to the line when the angler lowers or reels the jig.

Build v57 restored all six painted fish pairs. Active fish use the high-resolution species paintings at their registered gameplay size. Ambient fish and selectors use the compact frames. The title uses the same kneeling Bryan, rod and pike artwork as the homepage.

Build v58 gives Mille Lacs Deep basin cells their own soft-bottom cutaway. C2 shows the mud flat and D4 shows the rocky reef. The map habitat selects the scenery.

In v59 the outing board showed Bryan working a short ice rod. Its Campaign button followed a loaded sled onto Mille Lacs. Tutorial shows Bryan guiding a beginner over the ice hole. Skills shows hands tying a jig. Marnie stands behind a bait counter in one continuous painting used on the Tackle shop button and in the shop. Portrait phones show the full lesson picture beside the introduction. Card corners and callout edges retain proportional brass hardware.

In v60 the selected sled painting spans the outing header. An original painted horizon extends its view on wide displays. The Campaign button uses a new field chart based on the playable Mille Lacs shoreline. The title, outing menus, Campaign map, shop, skills, pause, recap and in-game My Lake use the full viewport. The lake and controls stay visible as the device changes size, and Exit restores the site.
