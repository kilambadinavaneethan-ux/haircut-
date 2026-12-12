# Recovery procedure

Before deployment, snapshot the database and Auth configuration, capture migration versions and the existing PostgREST hook, then rehearse restoration in a separate environment.

If checkout fails, stop new orders, retain webhook and refund reconciliation, and track every outstanding reference. Freeze settlement actions while investigating discrepancies. Use a compensating ledger entry through an audited dispute decision. Never edit the ledger or delete historical tickets to repair balances.

Roll back web and mobile releases only to versions compatible with the installed RPCs. Keep commission disabled and preserve the account guard. An old version of admin_delete_user_account can destroy shops. Prefer forward fixes. Restore snapshots into isolated infrastructure for comparison and reconcile intervening payments before any approved cutover.
