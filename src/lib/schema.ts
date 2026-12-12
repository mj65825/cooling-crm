// SQLite schema. Applied automatically by db.ts on startup (idempotent).
export const SCHEMA = `
create table if not exists teams (
  id integer primary key,
  name text not null
);

create table if not exists users (
  id integer primary key,
  email text not null unique collate nocase,
  full_name text not null,
  role text not null check (role in ('admin','manager','rep')),
  team_id integer references teams(id),
  password_hash text,            -- null until the invite is accepted
  totp_secret text,              -- null until 2FA is set up
  totp_enabled integer not null default 0, -- 1 once the user confirmed a code
  last_totp_step integer,        -- blocks re-using the same code twice
  locale text not null default 'en-IN',  -- number/date style, e.g. en-IN or en-US
  active integer not null default 1,
  failed_logins integer not null default 0,
  locked_until text,
  created_at text not null default (datetime('now'))
);

create table if not exists sessions (
  token_hash text primary key,
  user_id integer not null references users(id) on delete cascade,
  expires_at text not null
);

create table if not exists invites (
  token_hash text primary key,
  user_id integer not null references users(id) on delete cascade,
  expires_at text not null
);

create table if not exists companies (
  id integer primary key,
  name text not null,
  country text,
  lead_source text check (lead_source in ('web','referral','trade_show','outreach','partner','other')),
  owner_id integer not null references users(id),
  created_at text not null default (datetime('now'))
);

create table if not exists contacts (
  id integer primary key,
  company_id integer not null references companies(id) on delete cascade,
  name text not null,
  email text,
  phone text,
  role text not null default 'other'
    check (role in ('engineering','procurement','decision_maker','other')),
  owner_id integer not null references users(id),
  created_at text not null default (datetime('now'))
);

create table if not exists deals (
  id integer primary key,
  company_id integer not null references companies(id) on delete cascade,
  title text not null,
  stage text not null default 'lead'
    check (stage in ('lead','qualified','sample_trial','quote','negotiation','won','lost')),
  value real not null default 0 check (value >= 0),
  currency text not null default 'USD' check (length(currency) = 3),
  expected_close text,
  confidence integer not null default 10 check (confidence between 0 and 100),
  lead_source text check (lead_source in ('web','referral','trade_show','outreach','partner','other')),
  product_line text,
  volume_litres real check (volume_litres is null or volume_litres >= 0),
  incoterms text check (incoterms is null or incoterms in
    ('EXW','FCA','CPT','CIP','DAP','DPU','DDP','FAS','FOB','CFR','CIF')),
  sample_shipped_on text,
  trial_result text check (trial_result is null or trial_result in ('pending','passed','failed')),
  owner_id integer not null references users(id),
  created_at text not null default (datetime('now'))
);

create table if not exists activities (
  id integer primary key,
  deal_id integer not null references deals(id) on delete cascade,
  type text not null default 'note' check (type in ('call','meeting','email','note')),
  body text not null,
  owner_id integer not null references users(id),
  created_at text not null default (datetime('now'))
);

create table if not exists follow_ups (
  id integer primary key,
  deal_id integer not null references deals(id) on delete cascade,
  due_date text not null,
  note text,
  done integer not null default 0,
  owner_id integer not null references users(id)
);

create table if not exists settings (
  key text primary key,
  value text not null
);
insert or ignore into settings (key, value) values ('timezone', 'Asia/Kolkata');

create table if not exists audit_log (
  id integer primary key,
  at text not null default (datetime('now')),
  user_id integer,
  table_name text not null,
  action text not null,
  row_id integer
);

-- The audit log can be added to, never edited or deleted.
create trigger if not exists audit_no_update before update on audit_log
begin select raise(abort, 'audit_log is append-only'); end;
create trigger if not exists audit_no_delete before delete on audit_log
begin select raise(abort, 'audit_log is append-only'); end;

create index if not exists idx_deals_owner on deals(owner_id);
create index if not exists idx_deals_stage on deals(stage);
create index if not exists idx_followups_due on follow_ups(owner_id, due_date);
create index if not exists idx_activities_deal on activities(deal_id);
`;
