# JK Stream employer payments

Employers make a one-time payment of ₹199 for Standard or ₹499 for Featured. Featured jobs are prioritised in the default local results for seven days from publication and remain listed afterward. Applying and browsing are free. Existing public listings remain visible. New postings require an account and stay private until payment is confirmed.

## Enable checkout

1. Activate your own Razorpay account, enable automatic capture and create its live API keys.
2. In the Razorpay dashboard, add a webhook for `https://jkstream.vercel.app/payments/razorpay/webhook`. Subscribe to `payment.captured` and `order.paid` and choose a separate random webhook secret.
3. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in the JK Stream server's Production environment and redeploy. The webhook secret must match step 2. Never put secrets in Expo, browser code, logs, or Git.
4. Confirm that the public session endpoint `/api/mobile/session` reports `posting.available` as true and `posting.test` as false. Check an employer's draft and the amount displayed in checkout.

Production requires a live key. The isolated JK Stream preview database supports Razorpay Test Mode only. Other previews cannot take payments. With missing credentials, the form saves private drafts. The schema adds the listing_order table without changing existing jobs. If the web role lacks schema creation privileges, run the SQLAlchemy migration as the database owner before deploying and grant the application only SELECT, INSERT and UPDATE on listing_order. This integration expects the configured permanent database and Flask session key.

## Testing and support

For the isolated Vercel preview, use the preview-only database role and test API keys in Preview settings. The checkout callback is verified on the server, even without a preview webhook. The production webhook secret is required.

For local tests use a local copy with an isolated database, Razorpay test keys, a test webhook secret and no VERCEL environment variables. Run `python -m unittest discover -s tests` to exercise verification with simulated responses. Use the mobile app's native build for Razorpay.

After an interruption, open **Post a local job → My postings** and check the payment before retrying. The server reuses the stored order, checks Razorpay for an earlier capture and publishes only once. The public job never contains payment IDs. Match the Razorpay receipt (jk_ followed by the draft reference) with the listing_order row for support. Refunds and disputes are handled in the merchant dashboard. A refund does not automatically remove the job.
