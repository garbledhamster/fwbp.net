# Private order recovery

The operations API is for a protected rehearsal deployment. It requires an `OPERATIONS_TOKEN` secret of at least 32 bytes. Store the secret in the deployment's secret manager, never in source or public assets. Responses are JSON and must not be cached. The token is a bearer credential: protect its distribution and rotate it if exposed. Keep the operations routes private and use HTTPS.

The examples assume `BASE` is the private deployment origin, `ORDER_REF` is the stable shop reference, and `OPS_TOKEN` is loaded into the operator's shell from a protected source. These examples pass the header to curl through standard input instead of placing the token in a command-line argument. Do not paste the token into an issue, evidence packet, chat or shell history.

```sh
curl --config - <<CURL
url = "$BASE/private/operations/controls"
header = "Authorization: Bearer $OPS_TOKEN"
CURL
```

To find the shop order, session, payment, fulfillment reason, draft and any saved shipment references:

```sh
curl --config - <<CURL
url = "$BASE/private/operations/orders/$ORDER_REF"
header = "Authorization: Bearer $OPS_TOKEN"
CURL
```

The output omits recipient and cart details. `nextAction` gives a recovery direction; confirm the state in Stripe and Printful before making a provider-side change. An order already in production or transit needs separate review of its payment and fulfillment status. The API does not cancel, refund or confirm a provider order.

For a paid owner order, read the invoice and its adjustments after `010-invoices.sql` has been applied to the order database:

```sh
curl --config - <<CURL
url = "$BASE/private/operations/orders/$ORDER_REF/invoice"
header = "Authorization: Bearer $OPS_TOKEN"
CURL
```

Cloudflare D1 holds the shop invoice. It preserves the item description, quantity, item price, shipping, tax, amount collected, currency and Stripe references at payment. A verified Stripe event saves the invoice and paid order in the same database transaction. The invoice endpoint omits the address and payment instrument. Adjustment rows hold the cumulative refunded amount observed at each Stripe event. Use the greatest observed amount, never the sum of those entries. Reviews, Stripe settlement and Printful tracking each retain their own provider records. Stripe invoice creation and automated receipt delivery are separate provider settings.

To record a refund or dispute that needs review, choose the actual reason and substitute it below:

```sh
curl --config - <<CURL
url = "$BASE/private/operations/orders/$ORDER_REF/hold"
header = "Authorization: Bearer $OPS_TOKEN"
header = "Content-Type: application/json"
request = "POST"
data = "{\"reason\":\"refund\"}"
CURL
```

A hold prevents an eligible unconfirmed order from being retried. Follow the next action for an order already in production or transit. Once an exception is corrected, an available retry checks the durable record and reconciles an existing draft before any creation. Do not retry an ambiguous provider response outside that path.

If the custom file is still processing, the retry returns HTTP 202 and `file_processing`. The shop retains the provider file ID and keeps the order eligible. Check the same order again after Printful finishes processing the file.

```sh
curl --config - <<CURL
url = "$BASE/private/operations/orders/$ORDER_REF/retry"
header = "Authorization: Bearer $OPS_TOKEN"
request = "POST"
CURL
```

Stop new checkout independently of paid-order recovery:

```sh
curl --config - <<CURL
url = "$BASE/private/operations/controls/checkout"
header = "Authorization: Bearer $OPS_TOKEN"
header = "Content-Type: application/json"
request = "POST"
data = "{\"open\":false}"
CURL
```

Pause new draft creation independently:

```sh
curl --config - <<CURL
url = "$BASE/private/operations/controls/drafts"
header = "Authorization: Bearer $OPS_TOKEN"
header = "Content-Type: application/json"
request = "POST"
data = "{\"paused\":true}"
CURL
```

Read controls after a change. `confirmationPaused` is always `true`: this candidate has no Printful confirmation path. Reopening checkout, resuming drafts, real provider use and a paid pilot remain subject to the recorded approvals and environment gates. Keep existing paid orders available for reconciliation when intake is closed. Document the revision, time, operator, redacted references and any outstanding evidence in the launch proof.

## Prepared owner sweatshirt

The private `/owner-sweatshirt.html` page orders one specific Charcoal L Gildan 18000, Printful variant `16884`. Set the owner offer's price and verified front and back file IDs and hashes in `OWNER_SWEATSHIRT_OFFER_JSON`. Match the file IDs in the fulfillment Worker's `OWNER_SWEATSHIRT_FILES_JSON` and enable `OWNER_SWEATSHIRT_DRAFT_ENABLED` there. Before opening checkout, verify that both Printful files report 2400 × 3200 and 200 dpi and that the variant accepts them as front and back. `OWNER_SWEATSHIRT_ONLY=true` limits new private checkout to this prepared sweatshirt. D1 stores the exact file IDs and hashes before opening Stripe, plus the invoice once Stripe confirms payment.

After leaving Stripe, the buyer can re-enter the same shipping address to resume the same open session. Expired, paid and ambiguous sessions require operator reconciliation. Once a paid order reaches Draft, open its external reference in Printful and compare both file IDs with the saved order before any approval to print. Leave the provider proof labeled “Do Not Fulfill” in draft.
