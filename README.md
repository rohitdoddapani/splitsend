# SplitSpend
Two teammates approve one agent's purchase of action items from a fictional transcript. The demo runs on loopback. Both contributor budgets are off-chain. The default mode simulates payments locally. The opt-in adapter targets Hedera testnet. Action items are a fictional fixture in both modes.

## Run from VS Code
Extract this project, open the folder containing package.json and use the integrated terminal with Node.js 24 or newer.

    npm ci
    npm start

Open http://127.0.0.1:4173. Request the 0.20 quote. Approve as A, then B. The receipt shows one simulated treasury payment and two action items. Refresh the page. Request the 0.10 follow-up and approve as both contributors. A has 0.04 and owes 0.07. B has 0.06 and owes 0.03. The 0.10 pool cannot cover A's share. The follow-up shows zero signer calls and preserves both balances.

The two buttons simulate two identities in a single local operator session. Do not expose this demo publicly. SQLite preserves state in splitspend.sqlite. To start a fresh persistent demo without disturbing previous runs, use SPLITSPEND_DB=demo-2.sqlite npm start with a new filename. For an ephemeral run use SPLITSPEND_DB=:memory: npm start.

## Architecture
Rohit's UI entry is ui.tsx, with styles in style.css. esbuild compiles it to dist/ui.js on startup. server.mjs hosts the React app and JSON API. The agent requests an unsigned HTTP 402 quote from the local provider. Its digest binds the transcript hash, resource, recipient, treasury, network, asset, amount, contributors' shares, expiry and unique quote ID. This mock uses a private JSON format. The paid tool returns deterministic fixture output.

ledger.mjs stores exact integer hundredths. BEGIN IMMEDIATE serializes final approvals and holds in SQLite. A checking quote deducts both holds from available funds. Settlement converts the same hold into the final debit. Repeated approvals only observe existing state. An attempt is durable before calling the provider. The simulated provider journals its receipt independently of finalization. Readback reconciles that original attempt. A missing record leaves both holds in checking for inspection.

## Test
    npm test
    npx playwright install chromium
    npm run test:browser

With an existing Chromium installation, set CHROMIUM_PATH to its executable. Tests use isolated in-memory databases and loopback ports 4174 and 4175. They cover altered and expired approvals, duplicate clicks, competing HTTP approvals, blocked requests, reconciliation, and the visible receipt after refresh.


## Opt-in Hedera x402 testnet adapter

The default npm start stays offline after installation. To prepare a live check, configure a dedicated funded HTS testnet treasury profile on your own machine. Use a disposable testnet-only key. Keep its file outside the project and never paste its contents in chat. Prepare these environment variables in the VS Code terminal:

| Variable | Value |
|---|---|
| SPLIT_MODE | testnet |
| SPLIT_TREASURY | Dedicated testnet account holding at least 0.20 units of the chosen HTS token |
| SPLIT_TESTNET_KEY_FILE | Local path to that account's SDK-readable private key |
| SPLIT_TOKEN | Testnet fungible token ID with 2–12 decimals and no custom fees |
| SPLIT_RECIPIENT | Separate testnet account able to receive the token |
| SPLIT_FACILITATOR | HTTPS base URL of a compatible x402 v2 facilitator |
| SPLIT_FEE_PAYER | Testnet fee payer advertised by its /supported endpoint |

For Circle testnet USDC with the hosted Blocky402 facilitator, set the public portion in your terminal:

    export SPLIT_FACILITATOR=https://api.testnet.blocky402.com
    export SPLIT_TOKEN=0.0.429274
    export SPLIT_FEE_PAYER=0.0.7162784

The fee payer was advertised on December 4, 2026. Recheck the [facilitator capabilities](https://api.testnet.blocky402.com/supported) if it changes. The 0.20 quote uses 200000 smallest units of [Circle testnet USDC](https://developers.circle.com/stablecoins/usdc-contract-addresses). Set your treasury, recipient and key-file path locally using the table above.

Run `npm run check:testnet` to check the facilitator and token against the initial 0.20 quote. This read-only command leaves the key file unopened. Treasury funding and recipient association still need separate verification.

Launch npm start and check the Hedera testnet banner, token ID and quoted amounts before approving. Testnet mode defaults to splitspend-testnet.sqlite. Use separate ledgers for different treasuries. The local gated service returns PAYMENT-REQUIRED. After reservation, the client revalidates the terms, persists the fee-payer transaction ID, partially signs an HTS transfer with the Hiero SDK, and retries the tool with PAYMENT-SIGNATURE. The service calls /verify then /settle and returns PAYMENT-RESPONSE. The app only marks a live receipt settled after reading a matching SUCCESS transfer from Hedera's testnet mirror. The receipt links to HashScan. Confirmation can lag. A missing or mismatched record retains the hold; the app does not resubmit.

This prototype supports the direct cryptoTransfer method and a facilitator that accepts signed transactions for testnet node 0.0.3. Facilitator interoperability, token association and actual settlement still need a live check. If a signed attempt stays unresolved, keep its database and inspect the original transaction ID before changing the budget. Human review is required for unresolved or failed submissions. The two contributor identities remain simulated in the local operator UI.

## Adapter verification
npm test also exercises the pinned Hiero SDK with an ephemeral local key and mocked facilitator and mirror responses. npm run test:adapter-browser runs the opt-in UI on port 4176 with a test-only preload that intercepts all external HTTP calls. It checks the receipt link shape and the zero-signer follow-up. Both browser suites accept CHROMIUM_PATH. No test accesses operator credentials or broadcasts a transfer.

[Hedera exact scheme](https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_hedera.md) · [Hiero JavaScript SDK](https://github.com/hiero-ledger/hiero-sdk-js)
