# Calculator and sandbox verification

A visitor previously saw thirteen pricing inputs, then a link to the setup guide. They had to re-enter their price in the Dashboard. The calculator now shows four primary inputs and a monthly estimate. Presets are illustrative. Fees and platform costs are available under the main inputs.

One click runs a read-only GET for a fixed synthetic forecast. The displayed price is hypothetical. This call has no wallet, signature, upstream URL input or settlement. A visitor can also skip the sample. Continuing opens a fresh editor with the selected price. For a new visitor this takes one email field, a link request and a click on the email link. Use the same browser within 20 minutes. Another device, unavailable storage or an expired handoff requires re-entering the price. A shared link contains all numeric assumptions in its fragment. It cannot create a draft.

A signed-in developer can import OpenAPI, enter their endpoint or fill the sample. They must supply their own payout wallet and save the draft before testing their upstream. The operation is private until the explicit publish step. The public example never counts as a successful seller test.

## Measurement

Use the existing Google tag on production public pages. A supported campaign link is [the GitHub quickstart](https://paygate402.com/tools/x402-pricing-calculator?utm_source=github&utm_medium=referral&utm_campaign=x402-quickstart). See shared/acquisition.ts for supported sources and campaigns. The tag skips unrecognized query parameters and fragments. Referral origins exclude paths. The tag stays off the email and Dashboard pages.

For the last 28 complete days, use GA4 sessions landing on the calculator as the denominator. Count sessions with pricing_edited, sample_started, sample_completed, sample_failed, estimate_shared and setup_started separately. Each event fires at most once per document. A retry may produce both failure and success. Setup may skip the sample. Never infer real payments, account creation or completed seller tests from these events.

Check first-party D1 attribution separately for calculator entries, sign-ins and first sandbox and publication timestamps. Compare first tests and publications within seven days of first sign-in only for fully observed cohorts. Exclude test fixtures. No visitor-level join with GA4. A live Google report is required to verify ingestion.

## Release checks

Run npm run build:web, npm run check:seo:local, node scripts/browser-public.cjs and node scripts/browser-seller.cjs with the dependencies in [the release guide](DEPLOY-PAYGATE402.md). Public checks stub the tag and server. The disposable seller test uses the local sign-in link in a second tab and exercises a real sandbox upstream. After deployment verify sample delivery and the new price on the sign-in page without submitting a live login or recording synthetic conversion traffic.
