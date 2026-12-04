# Private merch checkout

Use this candidate to prove the white FWBP Classic tee in medium, with the original black artwork on the front. The server quotes $28 per shirt, $4.95 US test shipping and $0 fixture tax. It checks the saved print layout and rejects other preview carts. The production garment, placement, quote, tax and shipping must be verified for the exact offer before any live pilot.

The existing public Worker serves the merch preview from its own assets. This staging Worker uses a separate asset build, D1 and Firebase fulfillment endpoint. Buyer pages and buyer order lookup require stage authentication. The Stripe webhook accepts only signed test events. Operators authenticate separately. Both new-order intake and draft creation start closed. The Firebase adapter can create and read a Printful draft. It cannot confirm an order.

## Rerun the no-money checks

From the repository root, use Node 24. Set `PLAYWRIGHT_MODULE` to the Playwright module and `CHROME_PATH` to a local Chrome executable if needed.

```sh
node --test shop/checkout/*.test.mjs functions/merch-fulfillment.test.mjs
node --test shop/checkout/journey.browser.mjs
node shop/checkout/build-assets.mjs shop/checkout/.stage-assets
wrangler d1 migrations apply CHECKOUT_DB --local --config shop/checkout/wrangler.stage.toml
wrangler deploy --dry-run --config shop/checkout/wrangler.stage.toml
```

The browser check opens the shop, adds the exact design, checks the price, cancels once and restores the cart. It then tests the return before payment, delivers a signed fixture event, replays the event and inspects one unconfirmed draft through the operator route. The fixture routes Stripe and Printful in process. They make no provider calls.

## Provision a real provider rehearsal

1. Reconnect the verified FWBP Stripe Sandbox, check its account in Stripe and verify authorized test access. Register the isolated stage HTTPS origin and D1. Keep production routing out of the staging config. Set the HTTPS origin without a trailing slash and the exact private Firebase URL as `CHECKOUT_ORIGIN` and `FULFILLMENT_URL`.
2. Set the protected Worker secrets `STAGE_ACCESS_PASSWORD`, `OPERATIONS_TOKEN`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `MERCH_FULFILLMENT_SECRET`. Use a strong ASCII password for the stage buyer. Prefer a Stripe Sandbox key with write access to Checkout Sessions and read access to Payment Intents, Charges and Disputes. Verify the key targets the Fishing With Bryan Sandbox. Confirm the browser authentication runs before assets and buyer lookup, and verify an unsigned request to the webhook cannot update an order.
3. Verify the intended Printful store, token scope and expiry, variant, approved production file and landed quote. Bind Firebase secrets `MERCH_FULFILLMENT_SECRET` (the same internal secret as the Worker), `PRINTFUL_TOKEN`, `PRINTFUL_STORE_ID` and `PRINTFUL_FRONT_FILE`. Use the approved Printful File Library ID or an HTTPS print-file URL for the last value. Deploy just the approved `merchFulfillment` Firebase function after verifying the target. Keep these values in protected provider settings.
4. Apply the migrations to the isolated stage D1 and deploy the stage Worker. Subscribe the Sandbox webhook to Checkout Session completion, async success, async failure and expiration, charge refunds and dispute creation. Open stage intake only after private ingress and the closed public route are verified. Use the [operator instructions](OPERATIONS.md) to enable stage draft work separately. Run a test card with a fictional US delivery address.
5. Save the test Checkout Session, signed event delivery, matching shop order and one Printful draft reference in the private proof packet. Inspect the file status, placement, quantity, costs and draft state in Printful. Deliver a repeat event and check that the same draft remains. Compare refund, failure and shutdown states with the operator instructions. Keep customer details and credentials out of the evidence.

## Stop and recover

Close new intake and pause draft creation separately with the protected operator routes in [OPERATIONS.md](OPERATIONS.md). Keep signed events and existing order lookup available to reconcile payments already underway. The retry route checks the held state, then checks Printful by the same external reference before it can create. If a provider response is lost, use the same shop order reference. Leave confirmation paused.

To remove the test UI, stop stage intake and route traffic back to the previous staging deployment, or remove the staging route after capturing and reconciling the test records. Do not roll back the D1 schema over paid records. The public merch preview is independently deployed. Live checkout, a paid pilot, and Printful confirmation require separate authorization.

## Private Cloudflare fixed-draft binding

The optional `FULFILLMENT_SERVICE` stage binding uses `wrangler.fixed-draft.stage.toml`, a separate Worker with no public route, workers.dev or preview URL. Both the binding and `FIXED_DRAFT_ENABLED` are closed by default. The service defaults to the fixed Classic tee and only creates unconfirmed drafts. When the binding is present it is authoritative: no network endpoint fallback occurs if it is missing or fails. Custom and seasonal checkout stay closed unless their separate stage and service gates are configured and verified. Existing legacy endpoint rehearsals continue when the binding is absent.

Before a hosted rehearsal, verify the account, service name and protected HTTPS stage ingress. Configure the dedicated Worker's `MERCH_FULFILLMENT_SECRET`, `PRINTFUL_TOKEN`, `PRINTFUL_STORE_ID`, and `PRINTFUL_FRONT_FILE` as protected secrets; the shared secret must match the stage. Do not add an external route. Confirm the exact store, scoped token and file, keep intake and drafts paused, and verify the binding with fixture providers before enabling the fixed service. A real Sandbox payment and real Printful draft are separate provider checks; never confirm the draft. Close intake and pause drafts after the rehearsal and reconcile any paid orders before changing routes or versions.

For local isolated Workerd verification, bundle with `wrangler deploy --dry-run --config shop/checkout/wrangler.fixed-draft.stage.toml --outdir <bundle-dir>`, then set `MINIFLARE_PATH` to an installed Miniflare 4 module and `FIXED_DRAFT_BUNDLE` to `<bundle-dir>/fixed-draft-service.js` and run `node shop/checkout/fixed-draft.workerd.mjs`. The fixture uses compatibility date 2026-05-11 for the available local runtime, and routes all provider traffic to an in-process fake. It proves service binding behavior, not remote configuration or Printful readiness. Run the Node tests in addition.

### Optional private custom and seasonal paths

The service exposes authenticated `/files` for Printful file creation/status and `/draft` for custom or seasonal orders only when separately enabled. `CUSTOM_FILES_ENABLED`, `CUSTOM_DRAFT_ENABLED`, and `SEASONAL_DRAFT_ENABLED` default to false on the service. `BOUND_CUSTOM_DRAFTS_ENABLED` and `BOUND_SEASONAL_DRAFTS_ENABLED` default to false on the stage; customer art also requires its existing upload, checkout, draft, retention and template gates. The service's `CUSTOMER_ART_TRANSFER_ORIGIN` must equal the stage HTTPS origin; seasonal files additionally need a verified `PRINTFUL_SEASONAL_ASSET_ORIGIN` and immutable digest. The stage binding never falls back to the legacy endpoint.

Keep these paths disabled until the flags, exact file/template, private transfer and secrets are checked in both Workers. Verify a real controlled Printful file fetch, retry after delayed/failed transfer, unconfirmed draft reconciliation and sample artwork separately before opening custom or seasonal payment. Fixture tests do not prove provider readiness or grant permission to deploy or launch. The existing render service, storage, buyer access and operational recovery remain separate gates.

## Private owner order

For one live owner purchase, use separate Cloudflare Workers, private artwork storage, and the `fwbp-merch-orders` D1 database. Build the private assets with `node shop/checkout/build-assets.mjs shop/checkout/.owner-pilot-assets --owner-pilot` and use `wrangler.owner-pilot.toml` for `order.fwbp.net`. The configuration defaults to closed. Keep the storefront Worker and sandbox deployment separate. Apply every migration, including `010-invoices.sql`, before any live payments. Configure the account's restricted live Stripe key, the live signing secret, buyer and operator authentication, and the verified print transfer under protected bindings. Point the signed Stripe destination at `https://order.fwbp.net/api/checkout/stripe-webhook` and subscribe to Checkout Session completion, async success, async failure and expiration, charge refunds and dispute creation.

The eligible cart is one White M Next Level 3600 with an uploaded design on the front. The buyer enters the shipping address in the private shop before leaving for Stripe. D1 keeps that address and the approved print snapshot. Before opening, verify the actual offer cost, shipping, live account and exact route, signed payment destination, print file transfer, phone layout, and both independent checkout and Printful controls. Confirm the actual Printful draft and final cost with the buyer and authorized operator before sending it to production.

The private checkout permits one outstanding or paid order. On cancel, the local order stays reserved until Stripe reports that the session expired. In Stripe, inspect its current status and expire an open, unpaid session when the buyer wants to start over. Wait for the signed expiry event to clear the hold. If a creation response was lost, reconcile the order reference with Stripe before making any further payment session. Closing checkout leaves existing webhooks, order recovery and invoices available.
