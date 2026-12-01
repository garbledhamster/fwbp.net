# Ice Fishing with Bryan · live game hot fixes

<!-- kal:overview
Open the game on Bryan’s site and choose Start Game. The outing board should fill the screen. Bryan and the lake introduce the choices at the top, and short painted signs lead into the game below.

This spec also follows the next two interactions Joe called out. Turning the auger should look like cutting into ice. When a saved fish earns coins, its reward should look ready to collect and clearly show when it has been paid.
-->

## Problem Statement

<!-- kal:section
A problem statement records what the player sees before a fix. Joe’s screenshot shows a tall hero beside four buttons with space left below. The reward control also looks inactive while a reward is available.
-->

Joe wants the outing menu to use the whole device. The left-hand hero and long button copy compete with the illustrations. The type on the main screen feels disconnected from a painted bait-shop sign. Drilling needs visible contact with the ice. An available Collect Reward looks grey, then becomes read-only after use.

## Solution

<!-- kal:section
A solution describes the experience. A player can identify an outing from the art and its caption, watch the auger cut, and tell whether a reward is waiting or already paid.
-->

Make the outing board fill the viewport, with a lake panorama across the top, illustrated choices underneath and a return control below them. Use short painted captions for actions and readable supporting type. Show a stationary ice surface, a moving auger and shavings that build with drilling progress. Give an available reward a bright claim action and a collected reward a readable receipt.

## User Stories

<!-- kal:section
These four stories name the player and the effect they should notice. The first two concern choosing an outing. The third and fourth follow the player onto the ice and into My Lake.
-->

1. As a desktop or phone player, I want the whole outing board to fit my screen so I can see the hero, the choices and the way back.
2. As a player choosing a mode, I want short painted labels so I can recognize Campaign, Tutorial and solo Practice, the shop and skills at a glance.
3. As a player drilling a hole, I want each turn to show the bit cutting deeper so I can see my progress even with reduced motion.
4. As a player with a saved catch, I want to distinguish an available reward from a collected one so I know whether there is an action to take.

## Implementation Decisions

<!-- kal:section
These decisions tell the implementer what the player will see. Joe supplied the layout and the bait-shop direction. Brush lettering is the first proposed treatment within that direction.
-->

- The full-screen layout applies to Choose an outing. Use one hero above the cards. Wide screens get four cards in a row. Portrait phones get two columns. Keep Back to site below the choices and all controls reachable in short landscape or enlarged text.
- Use the existing Mille Lacs and Bryan illustrations. Compare enamel sign, brush lettering and tackle-box stencil mockups. Use brush lettering for the first live pass. Give the title screen’s actions the same lettering. Present Practice as a short caption under Tutorial. Keep detailed instructions in accessible descriptions and existing menu help.
- Show drilling progress against fixed ice. Move the auger, expose shavings as the hole deepens, and let reduced-motion players see the current cut immediately. Keep existing turn, skip and completion controls.
- In My Lake and Day Recap, distinguish available, saving, collected and empty rewards with legible text and styling. A successful claim identifies its receipt. A failed claim can be retried. Use the existing coin and save rules.

## Testing Decisions

<!-- kal:section
Each ticket has one focused check through its normal screen. The menu check exercises size and navigation. Drilling and rewards are checked through their visible state changes.
-->

Open the game from the site. Check the board and buttons at desktop, portrait-phone and short landscape sizes and use the way back. Check that the lettering loads, its captions fit and Practice is discoverable. Turn the drill, observe the cut, then enter the hole. Check the reduced-motion state. Open an earned reward, collect it and reopen it. The balance must increase once and the receipt must persist.

## Dependencies and sequencing

<!-- kal:section
Each of the four changes has a working starting point in the live game. The layout and the lettering share a screen, so their published build can be checked together. The drill and the reward can ship when their own checks pass.
-->

Public game 1.0, site build v53, is the starting point. The four implementation slices can start independently once ticketed. Use the existing numbered release route. Joe requested that known fixes go live as soon as their focused checks pass. Confirm each change on the public site and link the release evidence from its issue.

## Out of Scope

<!-- kal:section
This boundary keeps the batch small. It covers the appearance of the drill and reward, plus the outing board and the title-screen type.
-->

New game modes, changes to drilling difficulty or coin payouts, and a redesign of the rest of Bryan’s site belong to separate requests.

## Further Notes

<!-- kal:section
This is the maintained record for the next hot fixes. Add later feedback to the affected story, keep mockup alternatives visible, and tie the actual live change to its repository ticket.
-->

Joe reported these four changes on December 1, 2026. The opening comparison uses the existing Campaign, Tutorial and Tackle Shop art. Exact ticket and release links are recorded below as work lands.

| Live change | Implementation ticket | Numbered release |
| --- | --- | --- |
| Full-screen outing board | [#42](https://github.com/garbledhamster/fwbp.net/issues/42) | [v54](https://fwbp.net/v54/play/) |
| Painted captions and main-screen buttons | [#43](https://github.com/garbledhamster/fwbp.net/issues/43) | [v54](https://fwbp.net/v54/play/) |
| Auger, fixed ice and shavings | [#44](https://github.com/garbledhamster/fwbp.net/issues/44) | [v54](https://fwbp.net/v54/play/) |
| Available and collected rewards | [#45](https://github.com/garbledhamster/fwbp.net/issues/45) | [v55](https://fwbp.net/v55/play/) |
