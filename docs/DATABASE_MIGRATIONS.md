# Database Migrations

Total forward migrations in `supabase/migrations/`: **33 files** (verified sequentially in isolated PGlite via `node scripts/check-database.mjs --types` and `npm run test:embedded`).

## Migration Rules

1. Never rewrite previously applied production migrations. Add forward, timestamped `.sql` files in `supabase/migrations/`.
2. PostgreSQL enum additions (`ALTER TYPE public.queue_status ADD VALUE IF NOT EXISTS ...`) are isolated in `20261213000001_queue_enum_states.sql` so the new `'called'` and `'skipped'` values commit before functions reference them in `20261213000002_complete_platform_upgrade.sql`.
3. After adding or changing migrations, run `node scripts/check-database.mjs --types` (requires `@electric-sql/pglite@0.3.14`) to validate all migrations from scratch and regenerate `packages/shared/src/types/upgrade.ts`.

## December 13, 2026 Additions

- `20261213000001_queue_enum_states.sql`: Adds `'called'` and `'skipped'` to `public.queue_status`.
- `20261213000002_complete_platform_upgrade.sql`: Adds `profiles.admin_scope` + `admin_set_admin_scope()`, `account_deletion_requests` + `get_account_policy()` / `set_account_policy()`, `shops` geo/media/offer/closure fields + `shop_holidays`, `services` category/discount/package fields, `shop_expenses` metadata, `staff_salary_records`, `customer_favourites`, `shop_reviews` report & moderation RPCs (`report_shop_review`, `moderate_shop_review`), `platform_settings` operational controls + `feature_flags` + `set_feature_flag()` + `set_platform_operational_settings()`, `payment_webhook_events`, `cancel_checkout_order()`, queue atomic RPCs (`call_queue_entry`, `skip_queue_entry`, `recall_skipped_entry`, `reassign_queue_barber`), `admin_settlement_overview()`, and multi-role `notify_transaction()`.
- `20261213000003_qa_fixes_and_moderation.sql`: Updates `verify_qr_checkin()` to allow `'called'` tickets, updates `get_estimated_wait_time()` to use `service_started_at` and count `'called'` entries ahead, blocks duplicate `'skipped'` tickets in `fn_assign_queue_number()` & `reserve_checkout()`, aligns `admin_settlement_overview()` statuses (`adjusted`/`reversed`), and adds `admin_list_reported_reviews()`.
- `20261213000004_remove_tamil_flag_and_parity.sql`: Retires the `tamil_language` feature flag for English-only operation.

Consolidated snapshot [supabase/setup_all.sql](../supabase/setup_all.sql) is synchronized through `20261213000004` (Stages N–V) and verified in PGlite against `supabase/tests/finance.sql`. Production deployment remains unapplied pending explicit authorization (`supabase db push` is not executed automatically).
