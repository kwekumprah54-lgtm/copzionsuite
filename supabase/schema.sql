-- ============================================================================
-- COP Zion Assembly Management Suite — Supabase PostgreSQL Schema & RLS
-- Run this script once in your Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Core Identity, Roles & Settings Tables
-- ----------------------------------------------------------------------------
create table if not exists public.users (
  id text primary key,
  uid text not null unique,
  email text not null,
  display_name text not null,
  username text,
  position text,
  date_of_birth text,
  gender text,
  role text not null default 'pending',
  active boolean not null default false,
  assembly_id text not null default 'cop-zion-main',
  phone text,
  officer_title text,
  ministry text,
  shepherding_group text,
  residential_address text,
  notes text,
  custom_permissions jsonb,
  created_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists public.role_grants (
  uid text primary key,
  role text not null default 'pending',
  active boolean not null default false,
  assembly_id text not null default 'cop-zion-main',
  use_custom_rules boolean not null default false,
  allowed_modules jsonb not null default '[]'::jsonb,
  writable_modules jsonb not null default '[]'::jsonb,
  approvable_modules jsonb not null default '[]'::jsonb,
  granted_by_uid text,
  updated_at timestamptz not null default now()
);

create table if not exists public.church_settings (
  id text primary key,
  assembly_id text not null unique,
  church_name text not null,
  district text not null default '',
  area text not null default '',
  address text not null default '',
  gps_address text not null default '',
  phone text not null default '',
  email text not null default '',
  currency text not null default 'GHS',
  service_categories jsonb not null default '[]'::jsonb,
  ministries jsonb not null default '[]'::jsonb,
  shepherding_groups jsonb not null default '[]'::jsonb,
  income_categories jsonb,
  sms_sender_id text not null default 'COP-ZION',
  sms_cost_per_unit double precision not null default 0.05,
  voucher_approval_threshold double precision not null default 500,
  updated_by_uid text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.system_counters (
  id text primary key,
  assembly_id text not null,
  prefix text not null,
  current_value integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 2. Membership, Member Self-Service Portal & Care Tables
-- ----------------------------------------------------------------------------
create table if not exists public.members (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  membership_number text not null,
  title text,
  first_name text not null,
  middle_name text,
  surname text not null,
  full_name text not null,
  date_of_birth text,
  gender text not null,
  marital_status text,
  hometown text,
  place_of_birth text,
  occupation text,
  education_level text,
  photo_url text,
  primary_phone text not null,
  alternative_phone text,
  email text,
  gps_address text,
  house_number text,
  residential_address text,
  suburb text,
  street_name text,
  emergency_contact_name text,
  emergency_contact_phone text,
  emergency_contact_relationship text,
  officer_class text not null default 'Member',
  shepherding_group text,
  ministry text,
  linked_convert_id text,
  linked_visitor_id text,
  water_baptised boolean not null default false,
  water_baptism_date text,
  baptism_minister text,
  baptism_district text,
  holy_spirit_baptised boolean not null default false,
  holy_spirit_baptism_date text,
  membership_status text not null default 'Active',
  is_suspended boolean not null default false,
  suspension_date text,
  suspension_reason text,
  suspension_end_date text,
  transfer_district text,
  transfer_date text,
  transfer_reason text,
  travel_date text,
  travel_destination text,
  travel_reason text,
  is_schooling boolean not null default false,
  school_name text,
  school_programme text,
  school_start_date text,
  school_expected_graduation text,
  school_notes text,
  onboarding_complete boolean default false,
  membership_class_completed boolean default false,
  notes text,
  archived boolean not null default false,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_members_assembly on public.members (assembly_id);

create table if not exists public.member_status_history (
  id text primary key,
  member_id text not null,
  assembly_id text not null default 'cop-zion-main',
  change_type text not null,
  previous_value text,
  new_value text not null,
  reason text,
  effective_date text not null,
  recorded_by_uid text not null,
  recorded_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists idx_member_status_history_member on public.member_status_history (member_id);

create table if not exists public.member_portal_profiles (
  portal_key text primary key,
  member_id text not null,
  assembly_id text not null default 'cop-zion-main',
  assembly_name text not null,
  membership_number text not null,
  title text,
  first_name text not null,
  middle_name text,
  surname text not null,
  full_name text not null,
  date_of_birth text,
  gender text not null,
  marital_status text,
  hometown text,
  place_of_birth text,
  occupation text,
  education_level text,
  photo_url text,
  primary_phone text not null,
  alternative_phone text,
  email text,
  gps_address text,
  house_number text,
  residential_address text,
  suburb text,
  street_name text,
  emergency_contact_name text,
  emergency_contact_phone text,
  emergency_contact_relationship text,
  officer_class text not null default 'Member',
  shepherding_group text,
  ministry text,
  water_baptised boolean not null default false,
  water_baptism_date text,
  baptism_minister text,
  baptism_district text,
  holy_spirit_baptised boolean not null default false,
  holy_spirit_baptism_date text,
  membership_status text not null default 'Active',
  is_schooling boolean not null default false,
  school_name text,
  school_programme text,
  school_start_date text,
  school_expected_graduation text,
  onboarding_complete boolean default false,
  membership_class_completed boolean default false,
  updated_at timestamptz not null default now()
);

create index if not exists idx_member_portal_member on public.member_portal_profiles (member_id);

create table if not exists public.converts (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  full_name text not null,
  gender text not null,
  phone text not null,
  email text,
  address text,
  conversion_date text not null,
  conversion_place text,
  follow_up_leader text,
  shepherding_group text,
  status text not null default 'Active Follow-up',
  linked_member_id text,
  notes text,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.convert_followups (
  id text primary key,
  convert_id text not null,
  assembly_id text not null default 'cop-zion-main',
  week_number integer not null,
  activity_type text not null,
  activity_date text not null,
  outcome text not null,
  notes text,
  recorded_by_uid text not null,
  recorded_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists idx_convert_followups_convert on public.convert_followups (convert_id);

create table if not exists public.visitors (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  full_name text not null,
  gender text not null,
  phone text not null,
  email text,
  address text,
  first_visit_date text not null,
  last_visit_date text not null,
  visit_count integer not null default 1,
  service_attended text,
  inviting_member text,
  follow_up_leader text,
  follow_up_status text not null default 'Pending',
  linked_member_id text,
  notes text,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.visitor_followups (
  id text primary key,
  visitor_id text not null,
  assembly_id text not null default 'cop-zion-main',
  activity_type text not null,
  activity_date text not null,
  outcome text not null,
  notes text,
  recorded_by_uid text not null,
  recorded_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists idx_visitor_followups_visitor on public.visitor_followups (visitor_id);

create table if not exists public.children (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  full_name text not null,
  date_of_birth text not null,
  gender text not null,
  guardian_member_id text,
  guardian_name text not null,
  guardian_phone text not null,
  guardian_relationship text,
  class_department text not null,
  dedicated_or_baptised boolean not null default false,
  attendance_count integer not null default 0,
  medical_or_ministry_notes text,
  archived boolean not null default false,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.baptisms (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  candidate_name text not null,
  member_id text,
  baptism_date text not null,
  venue text not null,
  officiating_minister text not null,
  district text,
  status text not null,
  certificate_number text,
  notes text,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Attendance Tables
-- ----------------------------------------------------------------------------
create table if not exists public.attendance_sessions (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  title text not null,
  service_category text not null,
  session_date text not null,
  start_time text,
  status text not null default 'Open',
  qr_token text not null,
  qr_expires_at text not null,
  present_count integer not null default 0,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance_records (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  session_id text not null,
  member_id text not null,
  member_name text not null,
  membership_number text,
  check_in_method text not null,
  status text not null default 'Present',
  recorded_by_uid text not null,
  correction_reason text,
  previous_status text,
  corrected_by_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_attendance_records_session on public.attendance_records (session_id);

-- 4. Double-Entry Finance & Accounting Tables
-- ----------------------------------------------------------------------------
create table if not exists public.accounts (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  code text not null,
  name text not null,
  account_type text not null,
  category text,
  ministry text,
  active boolean not null default true,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.journal_entries (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  entry_number text not null,
  entry_date text not null,
  description text not null,
  reference_type text not null,
  reference_id text,
  status text not null default 'Posted',
  reversed_by_entry_id text,
  reverses_entry_id text,
  total_debit double precision not null default 0,
  total_credit double precision not null default 0,
  lines jsonb not null default '[]'::jsonb,
  idempotency_key text not null unique,
  posted_by_uid text not null,
  posted_by_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  receipt_number text not null,
  transaction_date text not null,
  week text,
  week_type text,
  category text not null,
  ministry_account text,
  amount double precision not null default 0,
  items jsonb,
  payment_method text not null,
  payer_name text,
  member_id text,
  debit_account_code text not null,
  credit_account_code text not null,
  status text not null default 'Posted',
  journal_entry_id text not null,
  notes text,
  recorded_by_uid text not null,
  recorded_by_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_vouchers (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  voucher_number text not null,
  voucher_date text not null,
  payee_name text not null,
  cheque_number text,
  description text not null,
  expense_account_code text not null,
  credit_account_code text not null,
  ministry_account text,
  items jsonb,
  amount double precision not null default 0,
  status text not null default 'draft',
  submitted_by_uid text not null,
  submitted_by_name text,
  first_approver_uid text,
  first_approver_name text,
  second_approver_uid text,
  second_approver_name text,
  rejection_reason text,
  journal_entry_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bank_deposits (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  deposit_date text not null,
  bank_name text not null,
  account_number text,
  slip_reference text not null,
  amount double precision not null default 0,
  reconciled boolean not null default false,
  reconciled_date text,
  notes text,
  recorded_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.budgets (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  fiscal_year integer not null,
  period text not null,
  account_code text not null,
  account_name text not null,
  ministry_account text,
  allocated_amount double precision not null default 0,
  notes text,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Assets, SMS & Immutable Audit Log Tables
-- ----------------------------------------------------------------------------
create table if not exists public.assets (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  asset_code text not null,
  name text not null,
  category text not null,
  description text,
  purchase_date text not null,
  purchase_value double precision not null default 0,
  useful_life_years integer not null default 5,
  salvage_value double precision not null default 0,
  location text not null,
  condition text not null,
  responsible_officer text,
  warranty_expiry text,
  document_ref text,
  archived boolean not null default false,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.asset_maintenance (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  asset_id text not null,
  asset_code text,
  asset_name text,
  maintenance_date text not null,
  maintenance_type text not null,
  vendor_or_technician text,
  cost double precision not null default 0,
  status text not null,
  notes text,
  recorded_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sms_campaigns (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  title text not null,
  template_type text not null,
  audience_type text not null,
  audience_filter text,
  message_body text not null,
  recipient_count integer not null default 0,
  delivered_count integer not null default 0,
  failed_count integer not null default 0,
  estimated_cost double precision not null default 0,
  status text not null,
  scheduled_for text,
  provider_ref text,
  created_by_uid text not null,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id text primary key,
  assembly_id text not null default 'cop-zion-main',
  actor_uid text not null,
  actor_email text not null,
  actor_role text not null,
  action text not null,
  module text not null,
  record_id text,
  summary text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on public.audit_logs (created_at desc);

-- ============================================================================
-- 6. Security Helper Functions & Atomic RPCs (SECURITY DEFINER)
-- ============================================================================

create or replace function public.is_bootstrap_admin_email()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'kwekumprah54@gmail.com';
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_bootstrap_admin_email()
    or exists (
      select 1
      from public.users u
      where u.uid = auth.uid()::text
        and u.role = 'admin'
        and u.active = true
    );
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select u.role
  from public.users u
  where u.uid = auth.uid()::text
  limit 1;
$$;

create or replace function public.current_user_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select u.active
  from public.users u
  where u.uid = auth.uid()::text
  limit 1;
$$;

create or replace function public.is_active_officer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users u
    where u.uid = auth.uid()::text
      and u.active = true
      and u.role not in ('pending', 'member')
  );
$$;

create or replace function public.has_role(allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users u
    where u.uid = auth.uid()::text
      and u.active = true
      and u.role = any(allowed_roles)
  );
$$;

create or replace function public.can_access_finance()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or public.has_role(array['presiding_elder', 'finance_secretary', 'local_secretary'])
    or exists (
      select 1
      from public.role_grants rg
      where rg.uid = auth.uid()::text
        and rg.active = true
        and (
          rg.allowed_modules ? 'finance'
          or rg.allowed_modules ? 'monthly_report'
          or rg.allowed_modules ? 'tithes_statement'
        )
    );
$$;

-- Atomic sequential code generator (ZA-001 for members, RCP-..., PV-..., JE-...)
create or replace function public.next_sequential_code(
  p_assembly_id text,
  p_counter_key text,
  p_prefix text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_next integer;
  v_year text;
begin
  if not public.is_active_officer() then
    raise exception 'Insufficient permissions to generate sequence code';
  end if;

  v_id := p_assembly_id || '_' || p_counter_key;
  v_year := extract(year from now())::int::text;

  insert into public.system_counters (id, assembly_id, prefix, current_value, updated_at)
  values (v_id, p_assembly_id, p_prefix, 1, now())
  on conflict (id) do update
    set current_value = public.system_counters.current_value + 1,
        updated_at = now()
  returning current_value into v_next;

  if p_counter_key = 'members' then
    return p_prefix || '-' || lpad(v_next::text, 3, '0');
  end if;

  return p_prefix || '-' || v_year || '-' || lpad(v_next::text, 4, '0');
end;
$$;

-- Exact-key read-only Member Self-Service Portal Lookup
-- Prevents anonymous directory listing/enumeration while allowing verified
-- members to view only their own profile using SHA-256(assembly|gender|fullName).
create or replace function public.lookup_member_portal_profile(p_portal_key text)
returns setof public.member_portal_profiles
language sql
stable
security definer
set search_path = public
as $$
  select *
  from public.member_portal_profiles
  where portal_key = p_portal_key
  limit 1;
$$;

grant execute on function public.lookup_member_portal_profile(text) to anon, authenticated;
grant execute on function public.next_sequential_code(text, text, text) to authenticated;

-- ============================================================================
-- 7. Row Level Security (Default-Deny)
-- ============================================================================

alter table public.users enable row level security;
alter table public.role_grants enable row level security;
alter table public.church_settings enable row level security;
alter table public.system_counters enable row level security;
alter table public.members enable row level security;
alter table public.member_status_history enable row level security;
alter table public.member_portal_profiles enable row level security;
alter table public.converts enable row level security;
alter table public.convert_followups enable row level security;
alter table public.visitors enable row level security;
alter table public.visitor_followups enable row level security;
alter table public.children enable row level security;
alter table public.baptisms enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;
alter table public.accounts enable row level security;
alter table public.journal_entries enable row level security;
alter table public.transactions enable row level security;
alter table public.payment_vouchers enable row level security;
alter table public.bank_deposits enable row level security;
alter table public.budgets enable row level security;
alter table public.assets enable row level security;
alter table public.asset_maintenance enable row level security;
alter table public.sms_campaigns enable row level security;
alter table public.audit_logs enable row level security;

-- Users table policies (prevent self privilege escalation)
drop policy if exists "users_select_own_or_admin" on public.users;
create policy "users_select_own_or_admin" on public.users
  for select to authenticated
  using (uid = auth.uid()::text or public.is_admin());

drop policy if exists "users_insert_self_or_admin" on public.users;
create policy "users_insert_self_or_admin" on public.users
  for insert to authenticated
  with check (
    public.is_admin()
    or (
      uid = auth.uid()::text
      and (
        (role = 'pending' and active = false)
        or (public.is_bootstrap_admin_email() and role = 'admin' and active = true)
      )
    )
  );

drop policy if exists "users_update_self_metadata_or_admin" on public.users;
create policy "users_update_self_metadata_or_admin" on public.users
  for update to authenticated
  using (uid = auth.uid()::text or public.is_admin())
  with check (
    public.is_admin()
    or (
      uid = auth.uid()::text
      and (
        (
          role = public.current_user_role()
          and active = public.current_user_active()
        )
        or (public.is_bootstrap_admin_email() and role = 'admin' and active = true)
      )
    )
  );

-- Role grants policies
drop policy if exists "role_grants_select_own_or_admin" on public.role_grants;
create policy "role_grants_select_own_or_admin" on public.role_grants
  for select to authenticated
  using (uid = auth.uid()::text or public.is_admin());

drop policy if exists "role_grants_write_admin_or_bootstrap" on public.role_grants;
create policy "role_grants_write_admin_or_bootstrap" on public.role_grants
  for all to authenticated
  using (public.is_admin() or (uid = auth.uid()::text and public.is_bootstrap_admin_email()))
  with check (public.is_admin() or (uid = auth.uid()::text and public.is_bootstrap_admin_email()));

-- Church settings policies
drop policy if exists "settings_select_officers" on public.church_settings;
create policy "settings_select_officers" on public.church_settings
  for select to authenticated
  using (public.is_active_officer());

drop policy if exists "settings_write_admin" on public.church_settings;
create policy "settings_write_admin" on public.church_settings
  for all to authenticated
  using (public.is_admin() or public.can_access_finance())
  with check (public.is_admin() or public.can_access_finance());

-- System counters policies (also accessible via RPC)
drop policy if exists "counters_officers" on public.system_counters;
create policy "counters_officers" on public.system_counters
  for all to authenticated
  using (public.is_active_officer())
  with check (public.is_active_officer());

-- Member portal profiles (strictly NO anonymous direct SELECT — only RPC lookup_member_portal_profile)
drop policy if exists "member_portal_officers_all" on public.member_portal_profiles;
create policy "member_portal_officers_all" on public.member_portal_profiles
  for all to authenticated
  using (public.is_active_officer())
  with check (public.is_active_officer());

-- Active Officer Operational Tables
do $$
declare
  t text;
begin
  foreach t in array array[
    'members',
    'member_status_history',
    'converts',
    'convert_followups',
    'visitors',
    'visitor_followups',
    'children',
    'baptisms',
    'attendance_sessions',
    'attendance_records',
    'assets',
    'asset_maintenance',
    'sms_campaigns'
  ]
  loop
    execute format('drop policy if exists "officers_all_%s" on public.%I', t, t);
    execute format(
      'create policy "officers_all_%s" on public.%I for all to authenticated using (public.is_active_officer()) with check (public.is_active_officer())',
      t, t
    );
  end loop;
end $$;

-- Finance Tables (restricted to authorized finance officers & admins)
do $$
declare
  t text;
begin
  foreach t in array array[
    'accounts',
    'journal_entries',
    'transactions',
    'payment_vouchers',
    'bank_deposits',
    'budgets'
  ]
  loop
    execute format('drop policy if exists "finance_all_%s" on public.%I', t, t);
    execute format(
      'create policy "finance_all_%s" on public.%I for all to authenticated using (public.can_access_finance()) with check (public.can_access_finance())',
      t, t
    );
  end loop;
end $$;

-- Audit Logs (append-only: INSERT allowed for authenticated, SELECT for admin/presiding_elder, UPDATE/DELETE denied)
drop policy if exists "audit_logs_insert_auth" on public.audit_logs;
create policy "audit_logs_insert_auth" on public.audit_logs
  for insert to authenticated
  with check (actor_uid = auth.uid()::text);

drop policy if exists "audit_logs_select_governance" on public.audit_logs;
create policy "audit_logs_select_governance" on public.audit_logs
  for select to authenticated
  using (public.is_admin() or public.has_role(array['presiding_elder']));

-- ============================================================================
-- 8. Enable Supabase Realtime & Base Grants
-- ============================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'users',
    'church_settings',
    'members',
    'converts',
    'visitors',
    'children',
    'baptisms',
    'attendance_sessions',
    'attendance_records',
    'accounts',
    'journal_entries',
    'transactions',
    'payment_vouchers',
    'bank_deposits',
    'budgets',
    'assets',
    'asset_maintenance',
    'sms_campaigns',
    'audit_logs'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then
      null;
    end;
  end loop;
end $$;

-- ============================================================================
-- 9. Self-Healing Profile Bootstrap RPC & Automatic Admin Provisioning
-- ============================================================================
-- Called by the web client on sign-in so kwekumprah54@gmail.com is always
-- provisioned as an active System Administrator even if auth.users triggers
-- are restricted on hosted Supabase.
create or replace function public.bootstrap_my_profile(p_display_name text default null)
returns setof public.users
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text;
  v_email text;
  v_is_admin boolean;
  v_display_name text;
  v_now timestamptz := now();
begin
  v_uid := auth.uid()::text;
  if v_uid is null or v_uid = '' then
    raise exception 'Authentication required';
  end if;

  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_is_admin := (v_email = 'kwekumprah54@gmail.com');
  v_display_name := coalesce(
    nullif(trim(p_display_name), ''),
    nullif(trim(auth.jwt() -> 'user_metadata' ->> 'display_name'), ''),
    nullif(trim(auth.jwt() -> 'user_metadata' ->> 'full_name'), ''),
    nullif(split_part(v_email, '@', 1), ''),
    case when v_is_admin then 'System Administrator' else 'Church Officer' end
  );

  insert into public.users (
    id, uid, email, display_name, position, role, active,
    assembly_id, officer_title, created_at, updated_at, last_login_at
  )
  values (
    v_uid,
    v_uid,
    v_email,
    v_display_name,
    case when v_is_admin then 'System Administrator' else null end,
    case when v_is_admin then 'admin' else 'pending' end,
    v_is_admin,
    'cop-zion-main',
    case when v_is_admin then 'System Administrator' else 'Pending Verification' end,
    v_now,
    v_now,
    v_now
  )
  on conflict (uid) do update
    set email = coalesce(nullif(excluded.email, ''), public.users.email),
        role = case when v_is_admin then 'admin' else public.users.role end,
        active = case when v_is_admin then true else public.users.active end,
        position = case when v_is_admin then 'System Administrator' else public.users.position end,
        officer_title = case when v_is_admin then 'System Administrator' else public.users.officer_title end,
        last_login_at = v_now,
        updated_at = v_now;

  if v_is_admin then
    insert into public.role_grants (
      uid, role, active, assembly_id, use_custom_rules,
      allowed_modules, writable_modules, approvable_modules,
      granted_by_uid, updated_at
    )
    values (
      v_uid, 'admin', true, 'cop-zion-main', false,
      '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
      v_uid, v_now
    )
    on conflict (uid) do update
      set role = 'admin', active = true, updated_at = v_now;
  end if;

  return query
  select *
  from public.users u
  where u.uid = v_uid
  limit 1;
end;
$$;

grant execute on function public.bootstrap_my_profile(text) to authenticated;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_is_admin boolean;
  v_display_name text;
begin
  v_email := lower(coalesce(new.email, ''));
  v_is_admin := (v_email = 'kwekumprah54@gmail.com');
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(v_email, '@', 1),
    'Church Officer'
  );

  insert into public.users (
    id, uid, email, display_name, position, role, active,
    assembly_id, officer_title, created_at, updated_at
  )
  values (
    new.id::text,
    new.id::text,
    v_email,
    v_display_name,
    case when v_is_admin then 'System Administrator' else null end,
    case when v_is_admin then 'admin' else 'pending' end,
    v_is_admin,
    'cop-zion-main',
    case when v_is_admin then 'System Administrator' else 'Pending Verification' end,
    now(),
    now()
  )
  on conflict (uid) do update
    set role = case when v_is_admin then 'admin' else public.users.role end,
        active = case when v_is_admin then true else public.users.active end,
        position = case when v_is_admin then 'System Administrator' else public.users.position end,
        officer_title = case when v_is_admin then 'System Administrator' else public.users.officer_title end,
        updated_at = now();

  if v_is_admin then
    insert into public.role_grants (
      uid, role, active, assembly_id, use_custom_rules,
      allowed_modules, writable_modules, approvable_modules,
      granted_by_uid, updated_at
    )
    values (
      new.id::text, 'admin', true, 'cop-zion-main', false,
      '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
      new.id::text, now()
    )
    on conflict (uid) do update
      set role = 'admin', active = true, updated_at = now();
  end if;

  return new;
end;
$$;

-- Safely attach auth.users trigger & backfill (never aborts script if auth schema is owned by supabase_auth_admin)
do $$
begin
  drop trigger if exists on_auth_user_created on auth.users;
  create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_auth_user();
exception when others then
  null;
end $$;

do $$
declare
  v_admin_uid text;
  v_admin_name text;
begin
  select id::text,
         coalesce(
           nullif(trim(raw_user_meta_data ->> 'display_name'), ''),
           nullif(trim(raw_user_meta_data ->> 'full_name'), ''),
           'System Administrator'
         )
    into v_admin_uid, v_admin_name
  from auth.users
  where lower(email) = 'kwekumprah54@gmail.com'
  limit 1;

  if v_admin_uid is not null then
    begin
      update auth.users
      set email_confirmed_at = coalesce(email_confirmed_at, now())
      where id::text = v_admin_uid
        and email_confirmed_at is null;
    exception when others then
      null;
    end;

    insert into public.users (
      id, uid, email, display_name, position, role, active,
      assembly_id, officer_title, created_at, updated_at
    )
    values (
      v_admin_uid, v_admin_uid, 'kwekumprah54@gmail.com', v_admin_name,
      'System Administrator', 'admin', true,
      'cop-zion-main', 'System Administrator', now(), now()
    )
    on conflict (uid) do update
      set role = 'admin',
          active = true,
          position = 'System Administrator',
          officer_title = 'System Administrator',
          updated_at = now();

    insert into public.role_grants (
      uid, role, active, assembly_id, use_custom_rules,
      allowed_modules, writable_modules, approvable_modules,
      granted_by_uid, updated_at
    )
    values (
      v_admin_uid, 'admin', true, 'cop-zion-main', false,
      '[]'::jsonb, '[]'::jsonb, '[]'::jsonb,
      v_admin_uid, now()
    )
    on conflict (uid) do update
      set role = 'admin', active = true, updated_at = now();
  end if;
end $$;

-- Shorten any legacy or year-prefixed member IDs (COP-ZION-YYYY-NNNN, ZA-YYYY-NNNN, ZA-0001) to ZA-NNN
do $$
begin
  update public.members
  set membership_number = 'ZA-' || lpad(
    coalesce(
      nullif(
        regexp_replace(membership_number, '^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?0*(\d+)$', '\1', 'i'),
        ''
      ),
      '1'
    ),
    3,
    '0'
  )
  where membership_number ~* '^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?\d+$'
    and membership_number <> (
      'ZA-' || lpad(
        coalesce(
          nullif(
            regexp_replace(membership_number, '^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?0*(\d+)$', '\1', 'i'),
            ''
          ),
          '1'
        ),
        3,
        '0'
      )
    );

  update public.member_portal_profiles
  set membership_number = 'ZA-' || lpad(
    coalesce(
      nullif(
        regexp_replace(membership_number, '^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?0*(\d+)$', '\1', 'i'),
        ''
      ),
      '1'
    ),
    3,
    '0'
  )
  where membership_number ~* '^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?\d+$'
    and membership_number <> (
      'ZA-' || lpad(
        coalesce(
          nullif(
            regexp_replace(membership_number, '^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?0*(\d+)$', '\1', 'i'),
            ''
          ),
          '1'
        ),
        3,
        '0'
      )
    );

  update public.attendance_records
  set membership_number = 'ZA-' || lpad(
    coalesce(
      nullif(
        regexp_replace(membership_number, '^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?0*(\d+)$', '\1', 'i'),
        ''
      ),
      '1'
    ),
    3,
    '0'
  )
  where membership_number ~* '^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?\d+$'
    and membership_number <> (
      'ZA-' || lpad(
        coalesce(
          nullif(
            regexp_replace(membership_number, '^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?0*(\d+)$', '\1', 'i'),
            ''
          ),
          '1'
        ),
        3,
        '0'
      )
    );
exception when others then
  null;
end $$;
