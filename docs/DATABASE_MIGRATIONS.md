# Forward migrations

Use a fresh disposable local Supabase project. Run `supabase start` in the repository with Docker available. The CLI applies the timestamped files in supabase/migrations in ascending order. Seeding is disabled. Do not use setup_all.sql or setup/ as installation sources. They include obsolete routines and development fixtures.

| December 12 suffix | Change                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| 000005             | Account states, Auth ban and session revocation, restrictive policies, PostgREST hook and audit                        |
| 000006             | Nullable historical amounts, generated totals, frozen fees, expenses, reviews, order and ledger tables, collection RPC |
| 000007             | Reservations, capture, refund, settlement summary, dispute and review RPCs                                             |
| 000008             | Chair pauses, queue and payment notifications, bounded discovery summary                                               |
| 000009             | Restricted device tokens and delivery queue                                                                            |

Check that the migrator owns the target tables and can change authenticator settings. An existing pre-request hook needs explicit chaining. Verify the hook is active on PostgREST and that Storage and Realtime honor restrictive policies. Auth bans involve internal tables. Verify compatibility with the exact local stack before rollout. Recovery defaults to 30 days in account_policy. Expired requests stay restricted pending manual privacy review. Do not hard-delete the Auth identity because historical cascade constraints still exist.

Run the [embedded check](TESTING.md) for a fast migration replay. `node scripts/check-database.mjs --types` regenerates the additive table file from catalog metadata. Run Prettier on that file. For a full schema comparison, run `supabase gen types typescript --local` into a temporary file and compare with the curated database.ts before replacing anything. The old db:types command overwrites the curated file.

Back up the schema and verify duplicate active tickets, stale services and unresolved financial balances before a staged upgrade. See [rollback](ROLLBACK.md).
