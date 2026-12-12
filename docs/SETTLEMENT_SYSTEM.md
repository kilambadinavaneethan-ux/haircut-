# Walk-in settlement

The shop records whether the fee was collected when completing a service. A single transaction locks the ticket, records the method and amount, and writes at most one walkin entry. Unpaid and uncollected fees stay outside the debt. Avoid manually changing queue status to correct a payment.

The amount due is the sum of walkin, settlement and reversal ledger entries. Payments and reversals are negative. A negative balance is a credit. Gross online receipts and refund entries are separate. A settlement reduces the receivable and never creates a second sale. Gateway charges reside on payment_orders.

The default due boundary is next Monday in the shop timezone. Daily and monthly boundaries use the next day or first of next month. Current balances roll forward. Permanent period invoices, aging, overdue reminders and automated credit payouts are pending.

In owner finance, enter a partial or full amount in rupees and refresh after hosted checkout. Only verified capture creates the settlement entry. Owners can submit a dispute and see recent decisions. Admin can resolve or reject one. Web admins can reverse an identified walk-in ledger item with an audit entry. A reversal changes the platform balance only. Separately verify any customer cash refund. The history view shows up to 100 ledger entries and 20 disputes.
