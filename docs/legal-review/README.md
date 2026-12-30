# Trimmly policy review packet

**Internal drafts only. No publication approval, legal sign-off or effective date.** Open [the offline reading and print copy](Trimmly-review.html) or edit the Markdown sources below. The HTML is a snapshot. Regenerate it or compare with the sources after edits. Bracketed passages identify missing information. Review the entire text, including the proposed account age, provider roles, payment flows and operational promises.

| Admin document type | English | Proposed version |
| --- | --- | --- |
| privacy_policy | [Privacy Policy](privacy-en.md) | 1.1.0 |
| terms_conditions | [Terms and Conditions](terms-en.md) | 1.1.0 |
| cancellation_refund_policy | [Cancellation and Refund Policy](refund-en.md) | 1.1.0 |
| wallet_policy | [Wallet Policy](wallet-en.md) | 1.1.0 |
| cookie_policy | [Cookie Policy](cookie-en.md) | 1.1.0 |

## Decisions before approval

| Responsible reviewer | Confirm and record |
| --- | --- |
| Operator | Legal entity, registered and correspondence addresses, applicable registrations, verified support email and phone, named grievance officer and a working route for people without an account. Test the contact and deletion links and avoid listing an unmonitored mailbox. |
| Product and counsel | Approve or revise the proposed 18+ account rule. Verify actual registration safeguards, salon visits involving children and guardian verification. Confirm the salon’s role, marketplace responsibilities, staff notices and partner contracts. |
| Privacy and engineering | Verify which processors receive data, countries, transfer arrangements and retention schedules. Confirm precise location sharing defaults, administrator access and logging. Provide a clear choice before saving or exposing coordinates. Test manual discovery, opt-out, deletion, attendance correction and alternative verification. |
| Support | Assign accountable teams for consent withdrawal, access, correction, nomination, deletion, payment disputes and grievances. Verify the recovery window and the deletion process across authentication, uploads, backups, attendance and financial records. Test signed-out recovery. Set separate response and escalation deadlines where necessary. |
| Finance and salons | Approve current checkout options and line items. ₹180 plus ₹5 is an illustration. Verify how salon collections, online fees, taxes, partial services, cancellations by either party, late arrivals and no-shows are handled. Publish no example as a fixed charge. |
| Payments and counsel | Approve the actual refund destination, timing, fees, failed and mixed payments, tracking and escalation. Review wallet issuer, permitted funding and redemption, limits, expiry, gifts, promotional credits, closure balances and settlement rules. Keep forced wallet-only refunds disabled. Check separate wallet and refund policies before enabling related features. |
| Legal reviewers | Confirm actual features, consumer disclosures, notice and consent flows, effective law on the intended launch date, clear English and accessibility. Record approvals separately for each version. Decide effective date, notice to existing users and whether fresh acceptance is required. |

## Implementation points to check

- [Customer location preferences](../../apps/customer/src/services/customerLocationPreferenceService.ts), [location default](../../supabase/migrations/20261213000008_customer_exact_location_default_on.sql) and [Admin map](../../apps/admin/mobile/src/services/adminAccountMapService.ts) distinguish device permission from server sharing. The repository supports saving exact coordinates with sharing on by default. Confirm actual deployed behaviour and access before launch.
- [Staff attendance](../../docs/PRIVACY_LOCATION_ATTENDANCE.md) and [geofencing](../../supabase/migrations/20261221000004_staff_geofencing_smart_attendance.sql) describe checks during work. A retention setting alone does not establish that old records are being purged.
- [Customer controls](../../apps/customer/src/screens/Profile/PrivacyLegalView.tsx) and [account lifecycle](../../supabase/migrations/20261212000005_account_lifecycle.sql) describe requests and recovery. Verify the configured window and actual final removal. Align the displayed help deadlines with the approved process.
- [Website enquiries](../../apps/website/src/forms/Enquiry.tsx) can open Gmail with form content in the URL. Explain this before handoff, minimise fields and avoid sensitive data. Confirm receipt separately from opening a draft.
- [Refund logic](../../packages/shared/src/utils/refundPolicy.ts) should be compared with enabled checkout modes and actual gateway reconciliation before promising specific outcomes.

## Review references for Indian counsel

- Check the [Digital Personal Data Protection Act](https://www.indiacode.nic.in/bitstream/123456789/22037/1/a2023-22.pdf), [commencement notification](https://www.meity.gov.in/static/uploads/2025/11/cc217843dc3bcb37b2b05bcc3b4e031f.pdf#page=2) and [2025 Rules and corrigendum](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025%3B). Commencement is phased. Determine which provisions, transitional privacy rules and complaint routes apply on the release date.
- Check the [Consumer Protection (E-Commerce) Rules](https://consumeraffairs.gov.in/public/upload/files/E%20commerce%20rules_1732703966.pdf#page=9) and amendments for applicability, operator and salon disclosures, cancellation parity, complaint acknowledgement and redress. If rule 4(5) applies, check the 48-hour acknowledgement and one-month redress requirements against the app's 30-day wording. Confirm the [National Consumer Helpline](https://consumerhelpline.gov.in/) reference.
- Review the [RBI prepaid instrument guidance](https://rbi.org.in/SCRIPTs/FAQDisplay.aspx?Id=126) with payments counsel before enabling funded balances or gift cards. Confirm the issuer and merchant arrangements. Compare the [wallet screen](../../apps/customer/src/screens/Wallet/WalletScreen.tsx) with actual expiry, redemption and closure processes. Do not infer authorisation from the app interface.
- Check [Cloudflare clearance settings](https://developers.cloudflare.com/cloudflare-challenges/concepts/clearance/) and deployed browser storage. Record the actual cookie names and lifetimes for each enabled feature. Compare the [theme control](../../apps/website/src/components/Chrome.tsx) and enquiry flows against that inventory.
- Obtain specific advice on payment handling and employment practices. This packet does not certify compliance.

## English-only publication dependency

For a private website preview, run `npm run review:policies` from the repository root. Open [Privacy Policy](http://127.0.0.1:3014/privacy-policy), [Terms and Conditions](http://127.0.0.1:3014/terms), [Cancellations and refunds](http://127.0.0.1:3014/refund-policy), [Wallet](http://127.0.0.1:3014/wallet-policy) or [Cookies](http://127.0.0.1:3014/cookie-policy) on this PC. Stop the server with Ctrl+C and restart it after editing a draft. Keep the preview on this PC. The regular website build does not import these drafts.

If the public site says a document is unavailable, check the **website** Pages project separately from the dashboards. Check the [deployment settings](../TRIMMLY_CLOUDFLARE_DEPLOYMENT.md) for the intended environment, including both `VITE_SUPABASE_URL` and the matching `VITE_SUPABASE_PUBLISHABLE_KEY`. They are embedded at build time. A change requires a new approved website build and deployment. Confirm the public policy reader is installed and an approved version is published and effective in that same environment. Never point the live site at test data.

The website displays English fields only. The current Admin validator and database constraints require a second language for each draft. Before entering new English-only versions, prepare and test an optional-translation workflow in staging under separate release approval. Preserve existing versions, consent records and review checks. Do not duplicate English into translation fields or enter placeholder text.

## Controlled handoff

1. Keep this folder outside public builds. The [shared validator](../../packages/shared/src/utils/compliance.ts) checks required fields and version format only. No backend record was created for this review.
2. Before any authorised entry in [Admin Legal & Compliance](../../apps/admin/mobile/src/screens/More/LegalComplianceScreen.tsx), confirm the document type and version are unused. The [draft save function](../../supabase/migrations/20261227000005_legal_privacy_compliance_system.sql) can update a matching draft. Never overwrite an existing review or published record.
3. After resolving bracketed text, separate the title, body and metadata. Keep review notes out of public copy. Verify rendering of both English documents. Keep status draft until explicit sign-off. Preserve previous versions and acceptance records.
4. Obtain separate publication approval. Check the [published-document gate](../../supabase/migrations/20261229000003_website_published_policy.sql) and [website policy page](../../apps/website/src/pages/Policy.tsx) for approved, published and effective content only. Recheck the website and app against the exact approved version.
