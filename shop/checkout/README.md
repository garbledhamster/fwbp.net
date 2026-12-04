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
