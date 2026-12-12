# Release gates

Hold production. Build locally with npm run build:admin and npm run build:owner. The generated dist folders are validation artifacts. Verify public build variables before any distribution.

1. Review the migrations, recovery policy, privacy retention, restore drill, auth hook ownership and permissions with the database operator.
2. Run the complete isolated integration job, verify Auth, RLS, Realtime and Storage, and exercise concurrent checkouts. Test both Edge Functions and scheduled jobs on approved test infrastructure.
3. Confirm fee disclosures and settlement balances against Razorpay test records. Resolve refund and webhook failures. Live mode is deliberately disabled.
4. Require coordinated client upgrades. Older clients cannot complete paid bookings against the upgraded schema. Run the [device checklist](TESTING.md), verify Android signing separately and record performance baselines.
5. Obtain explicit approval for production changes, payment activation or publishing. Monitor pending captures, failed jobs, credit balances, notification failures and access errors.
