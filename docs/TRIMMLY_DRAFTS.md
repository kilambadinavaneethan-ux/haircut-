# Trimmly drafts for review

These drafts are offline editorial material. No change to a published policy, existing consent, email delivery, sender or authentication link is implied.

## Customer information

**About Trimmly**

Your style. Your time. Find a salon, book an appointment or join a queue, and follow your visit in Trimmly.

**Account deletion**

In Trimmly, open **Profile → Privacy & Legal → Delete My Account**. Read the information on the screen before you confirm your request.

**Support and grievances**

Open **Profile → Privacy & Legal → Contact Support & Grievance**. Enter a subject and describe what happened. Never include your password, one-time codes or payment credentials.

## Policy review

Use the editable templates in [shared compliance configuration](../packages/shared/src/utils/compliance.ts) to prepare a new draft version of each document. Keep prior versions, acceptance timestamps and the registered entity unchanged. Review both language variants where provided. Do not publish or assign a new effective date during the brand migration.

| Draft heading                          | Existing template            | Check before approval                                                               |
| -------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------- |
| Trimmly Privacy Policy                 | `privacy_policy`             | Keep the verified controller and grievance contacts. Check the deletion path above. |
| Trimmly Terms and Conditions           | `terms_conditions`           | Keep the contracting entity, roles and existing service terms.                      |
| Trimmly Cookie Policy                  | `cookie_policy`              | Keep storage descriptions aligned with the existing web controls and key names.     |
| Trimmly Cancellation and Refund Policy | `cancellation_refund_policy` | Preserve eligibility, amounts, time limits and destination rules.                   |
| Trimmly Wallet Policy                  | `wallet_policy`              | Use Trimmly Cash and Trimmly Credits consistently. Preserve existing restrictions.  |

## Email copy

The bracketed fields describe existing event data for the template editor. Never send the brackets literally. Reuse the provider's verified placeholders, escaping, delivery controls, recipients and action links. Preserve required footers, registered sender details, original receipts and reference IDs. Only send confirmations for verified events with the corresponding status.

| Event                 | Subject                               | Body                                                                                                                |
| --------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Welcome               | Welcome to Trimmly                    | Your style. Your time. Open Trimmly to discover salons near you.                                                    |
| Verification          | Verify your Trimmly email             | Use [existing verification action] to confirm your email address. If you did not request this, ignore this message. |
| Password reset        | Reset your Trimmly password           | Use [existing recovery action] to choose a new password. If you did not request this, ignore this message.          |
| Appointment confirmed | Your Trimmly appointment is confirmed | You're booked at [salon] on [local date] at [local time and zone]. Open My Appointments for details.                |
| Queue confirmed       | You've joined the queue on Trimmly    | You're in the queue at [salon]. Open My Queue for the latest status.                                                |
| Payment confirmed     | Trimmly payment successful            | We received [amount] for [purpose]. Payment reference [reference].                                                  |
| Refund processed      | Trimmly refund processed              | Your refund of [amount] was processed for payment [reference]. Check your payment history for details.              |
| Wallet transaction    | Trimmly Wallet update                 | [transaction type] for [amount] is [status]. Open Trimmly Wallet for details.                                       |
| Support               | Trimmly support request received      | We received your request. Keep [case reference] for follow-up.                                                      |

Review auth subjects and bodies in each environment separately. Keep the current verified sender until domain ownership, mailbox delivery and DNS authentication are verified. Preview using synthetic data and an isolated mail sink. Do not send tests to customers.
