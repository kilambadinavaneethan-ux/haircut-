import { createRequire } from 'node:module';
const load = createRequire(new URL('../.system_generated/package.json', import.meta.url));
const { PGlite } = load('@electric-sql/pglite');
const { uuid_ossp } = load('@electric-sql/pglite/contrib/uuid_ossp');
import fs from 'node:fs';
const db = new PGlite({ extensions: { uuid_ossp } });
await db.exec(`create role authenticated; create role service_role bypassrls; create role anon;create role authenticator;
create schema auth; create schema extensions;create schema storage;
create publication supabase_realtime;
create table auth.users(id uuid primary key, email text,phone text,raw_user_meta_data jsonb,banned_until timestamptz);
create table auth.sessions(user_id uuid);
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
create function auth.role() returns text language sql as $$select 'authenticated'::text$$;
create table storage.objects(id uuid,bucket_id text,name text,owner uuid);
create table storage.buckets(id text primary key,name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`);
const fixture = process.argv.includes('--website') ? 'website.sql' : 'finance.sql';
for (const f of fs.readdirSync('supabase/migrations').sort().concat([fixture])) {
  const s = fs
    .readFileSync(
      f === fixture ? 'supabase/tests/' + fixture : 'supabase/migrations/' + f,
      'utf8'
    )
    .replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/gi, '');
  try {
    await db.exec(s);
    console.log(f);
  } catch (e) {
    console.log(
      f,
      e.message,
      e.where,
      e.detail,
      s.slice(Math.max(0, e.position - 100), Number(e.position) + 130)
    );
    throw e;
  }
}

// Only these additive tables are generated here. Supabase CLI remains authoritative for the complete schema.
const names = [
  'account_policy',
  'account_deletion_requests',
  'shop_holidays',
  'staff_salary_records',
  'customer_favourites',
  'feature_flags',
  'payment_webhook_events',
  'shop_reviews',
  'shop_expenses',
  'payment_orders',
  'financial_ledger',
  'settlement_disputes',
  'staff_breaks',
  'device_push_tokens',
  'notification_logs',
  'customer_location_preferences',
  'service_categories',
  'staff_services',
  'staff_schedules',
  'salon_facilities',
  'salon_resources',
  'appointments',
  'appointment_services',
  'appointment_reservations',
  'queue_entry_services',
  'customer_salon_preferences',
  'stylist_reviews'
];
const tables = [];
for (const name of names) {
  const { rows } = await db.query(
    "select column_name,data_type,is_nullable from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position",
    [name]
  );
  if (!rows.length) throw Error('Missing ' + name);
  const fields = rows
    .map(
      r =>
        r.column_name +
        ':' +
        (r.data_type === 'boolean'
          ? 'boolean'
          : /integer|numeric|double precision|real/.test(r.data_type)
            ? 'number'
            : 'string') +
        (r.is_nullable === 'YES' ? '|null' : '')
    )
    .join(';');
  const insert =
    name === 'shop_expenses'
      ? '{shop_id:string;category:string;amount_paise:number;expense_date?:string;description?:string|null;receipt_url?:string|null}'
      : name === 'shop_reviews'
        ? '{queue_id:string;shop_id:string;rating:number;comment?:string|null}'
        : name === 'customer_favourites'
          ? '{shop_id:string;customer_id?:string}'
          : name === 'shop_holidays'
            ? '{shop_id:string;holiday_date:string;reason?:string|null}'
            : name === 'staff_salary_records'
              ? '{shop_id:string;user_id:string;staff_name:string;amount_paise:number;pay_month:string;status?:string;notes?:string|null}'
              : name === 'customer_location_preferences'
                ? '{user_id?:string;location_sharing_enabled:boolean;approximate_latitude?:number|null;approximate_longitude?:number|null;city?:string|null;district?:string|null;location_updated_at?:string|null}'
                : name === 'customer_salon_preferences'
                  ? '{customer_id?:string;preferred_salon_type:string}'
                  : name === 'stylist_reviews'
                    ? '{queue_id?:string|null;appointment_id?:string|null;shop_id:string;barber_id:string;customer_id?:string;rating:number;comment?:string|null}'
                    : name === 'staff_services'
                      ? '{shop_id:string;barber_id:string;service_id:string;custom_duration_minutes?:number|null;is_active?:boolean}'
                      : name === 'staff_schedules'
                        ? '{shop_id:string;barber_id:string;day_of_week:number;start_time:string;end_time:string;is_working?:boolean}'
                        : 'never';
  const update =
    name === 'shop_expenses'
      ? '{category?:string;amount_paise?:number;expense_date?:string;description?:string|null;receipt_url?:string|null}'
      : name === 'shop_reviews'
        ? '{rating?:number;comment?:string|null;updated_at?:string}'
        : name === 'staff_salary_records'
          ? '{amount_paise?:number;status?:string;paid_at?:string|null;notes?:string|null}'
          : name === 'customer_location_preferences'
            ? '{location_sharing_enabled?:boolean;approximate_latitude?:number|null;approximate_longitude?:number|null;city?:string|null;district?:string|null;location_updated_at?:string|null}'
            : name === 'customer_salon_preferences'
              ? '{preferred_salon_type?:string;updated_at?:string}'
              : 'never';
  tables.push(
    name + ':{Row:{' + fields + '};Insert:' + insert + ';Update:' + update + ';Relationships:[]}'
  );
}
if (process.argv.includes('--types'))
  fs.writeFileSync(
    'packages/shared/src/types/upgrade.ts',
    '// Generated by scripts/check-database.mjs --types. Client writes are restricted.\nexport type UpgradeTables={' +
      tables.join(';') +
      '}\n'
  );
await db.close();
