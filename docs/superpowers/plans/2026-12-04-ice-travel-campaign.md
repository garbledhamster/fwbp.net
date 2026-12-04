# Campaign ice travel and fishing camp implementation

**Scope and approval.** Builder Design Document DFFC-DD9D, *Ice Travel and Fishing Camp Progression Spec* SHA-256 4c5aea6af3d637c784138197efecb582d2f3286a1c549a8455a4184ae7775667, GitHub #109–117. Joe approved the ticket set and requested the complete verified live build on December 4. Kal owns the integrated candidate and release. The working baseline is public v83 at 5527fe3. All 82 existing game tests pass there.

## Checks and owners

| Issue | Owner | Outcome and check |
| --- | --- | --- |
| #109 | Ask Schell seat | Select distinct eligible near and far spots in the normal Campaign map, see the estimate and ramp start, and reach the same captured day/spot for new or open routes. Verify Back, reload, stale day, clock, attempts and existing shop/Practice entries. |
| #111 | Game Playtest seat | Drive the same fixed obstacle route using phone buttons and keyboard. Check calm opening, visible hazards and coins, smooth turns, a bump and recovery, pause, narrow view and reduced motion. |
| #110 | Builder checker seat | Unit-check profile transaction outcomes for valid arrival, same trip retry, wallet and save/day change, cancel, guest/permit/quiet hole and old saves. Observe integrated browser wallet once. |
| #112 | Builder checker seat after #110 | On an empty and an old profile, unlock Snowdog from Campaign-earned fixture coins, equip it, reload, choose Walk once and verify the Snowdog remains the default. Validate insufficient balance and replay-safe purchase. |
| #113 | Kal | Configure the four later rides and common timing basis. Compare clean near/far and vehicle durations. Check owned options and distinct feel. |
| #115 | Kal, with the Game Playtest seat after #111 | Show anglers and camps in the crossing and above the hole. Compare actual occupancy and inspect silhouettes at narrow and desktop sizes. |
| #116 | Kal | Purchase, equip and decorate a tent in the actual Campaign path. Verify compatible placements, move/remove, wallet, saved visuals and reload. |
| #114 | Kal after common camp contracts | Purchase and switch to the ice castle, place a TV, check distinct slots, reject incompatibility and restore both shelters after a reload. |
| #117 | Kal and Game Playtest seat | Test full integrated normal Play entry, existing v83 regressions, phone and keyboard, deterministic timed route and stale/retry cases. Compare visual states with the approved scene. Publish one numbered Pages release and verify its live play route and rollback point. |

## Integration contracts

Travel catalog exports travelVehicles, vehicleById, travelOptions and routeFor from a pure module. Each mode is identified by walk, snowdog, snowmobile, car, truck or snow-tractor. The route returns durationMs, distance and maxCoins for the selected map cell and mode. Joe capped a full walk near two minutes and favored the truck at two to three times faster. The candidate uses 120 seconds Walk and 40 seconds Truck. All other rides fall between those times. Shorter trips scale from the same ramp and each spot has its own bearing and obstacle layout. Travel never spends a fishing attempt.

The crossing implements runIceTravel({ cell, modeId, applyArrival }). Its promise resolves with a result of arrived, back or rejected and optional message. The asynchronous applyArrival({ coins }) returns a status of arrived, rejected or retry, with optional message. The same immutable trip token is used on retry. The Campaign map owns commitment and the actual drill/scout/fish transition.

The existing transactional profile is authoritative. Travel uses profile.travel.owned and profile.travel.equipped plus persisted credit receipts. Apply complete-travel with dayId, cellId, tripId, modeId and coins; successful completion, including a valid replay, is travel-arrived. Apply buy-vehicle or equip-vehicle with vehicleId. The camp model uses profile.camp with owned shelters, owned decor, current shelter and placements. Fixtures can prove each part without other scenes running.

## Release and rollback

Use the root game files for development; numbered archives stay immutable. Keep commit and branch work out of public deployment. The existing gitpush script on main archives the release, updates the homepage build marker and publishes once. Include the new Campaign modules and styles in the frozen archive manifest. Rebase or merge without discarding newer main changes if the remote advances. Record exact local and numbered URLs, Pages build and matching hashes. If needed, restore the previously verified game links and root files through a new coordinated release. The previous public /v83/play/ archive remains available.

## Checkpoint

- [x] Owner approved the exact reviewed To Spec draft and requested Code for Me through a verified live update.
- [x] Verified v83 remote baseline and 82 passing existing game unit tests.
- [x] Roundtable implemented and reviewed the nine scoped slices. Candidate has 103 passing game unit tests.
- [x] Normal-entry browser exercised Walk, first Snowdog purchase, equipment, one-trip override, coin receipt replay, reload, exact-hole drilling and second-tab return. Chrome and WebKit both exercised tent/castle purchases, placement, above-ice visuals and reload. Desktop and phone viewport proofs show different routes. The first uncoached physical-phone session is a separate observation.
- [ ] Numbered public release and readback of all owning records.
