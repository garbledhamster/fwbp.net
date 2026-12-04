# Merch launch rehearsal

This is a local proof from the actual editor cart to a simulated paid order and mock Printful draft. It runs outside the public storefront. Stripe and Printful calls are simulated. No provider credentials or real card data are needed.

Use Node 24 and Playwright. Set `PLAYWRIGHT_MODULE` to an installed module path and `CHROME_PATH` to your Chrome executable if Playwright is installed outside this checkout.

```sh
node --test shop/rehearsal/order-flow.test.mjs
node shop/rehearsal/run.mjs /tmp/fwbp-merch-launch-proof
```

The runner emits a redacted `browser-to-draft.json` transcript plus a disposable SQLite order ledger in a fresh run subdirectory. Its only offer fixture is a Next Level 3600 White M wearing the FWBP Classic front. The locked quote uses the previously recorded $28 retail price and $4.95 shipping as test values. Its front file identifier is a fixture. Production print output, tax, provider calls and physical fulfillment still need their own evidence.
