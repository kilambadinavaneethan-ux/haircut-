# QuickCut Business Rules

1. **Free for Shops & Staff**: Shop owners and barbers pay ₹0 subscription, ₹0 monthly fee, and ₹0% / ₹0 commission on haircut service revenue (`calculateOwnerCommission` returns `0` paise).
2. **Customer Convenience Fee**: Default convenience fee is ₹5 (`500` paise) per eligible completed/collected transaction, configurable by Super Admin with effective timestamps and enable/disable controls in `platform_settings` / `convenience_fee_settings`.
3. **Online Booking Split**: Online customers pay the convenience fee (default ₹5) directly to QuickCut via Razorpay checkout and pay the haircut service amount (e.g. ₹150) directly to the shop. Owner settlement due is ₹0.
4. **Walk-In Collection & Settlement Split**: Walk-in customers pay both the service price and convenience fee directly to the shop (`₹155` total for ₹150 haircut + ₹5 fee). The collected convenience fee (`₹5`) becomes an owner settlement obligation to QuickCut. Default settlement period is **Weekly** (configurable to Daily, Weekly, or Monthly).
5. **Cancellation, No-Show & Uncollected Exclusions**:
   - Cancelled or no-show bookings retain no platform fee. Eligible online convenience fees refund exactly once; cancelled/uncollected walk-ins create no owner settlement obligation.
   - Changing a service's catalog price or the platform convenience fee never alters historical transaction snapshots (`service_price_paise`, `convenience_fee_paise`, `discount_paise`, `collected_paise`).
6. **Financial Accounting Integrity**: All monetary amounts are stored as integer paise. Accounting uses append-only ledger entries (`financial_ledger`) and compensating entries for reversals/refunds. Duplicate webhooks, duplicate callbacks, and repeat service completions are rejected idempotently on the server.
7. **Shop-Local Timezone & Account Governance**: Reporting uses `Asia/Kolkata` (`IST`) by default. Account deactivation supports configurable recovery windows (default 30 days via `account_deletion_requests`), protects the last active admin, supports ownership transfer, and preserves historical financial records.
