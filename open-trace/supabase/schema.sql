-- OPEN TRACE PostgreSQL / Supabase Schema
-- Run in Supabase SQL editor when connecting an external Supabase project.

create extension if not exists "pgcrypto";

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null,
  project_url text,
  funding_organisation text not null,
  funding_purpose text not null,
  accounting_currency text not null default 'INR',
  total_funding_minor bigint not null check (total_funding_minor > 0),
  reserved_amount_minor bigint not null default 0 check (reserved_amount_minor >= 0),
  distributable_fund_minor bigint not null check (distributable_fund_minor > 0),
  minimum_payout_minor bigint not null default 0 check (minimum_payout_minor >= 0),
  settlement_mode text not null default 'ERC20_SEPOLIA',
  settlement_token_symbol text not null default 'OTINR',
  settlement_token_address text,
  settlement_token_decimals integer not null default 18,
  exchange_rate numeric(24, 8) not null default 1,
  start_date date not null,
  end_date date not null,
  distribution_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists scoring_models (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  version integer not null default 1,
  work_quantity_weight numeric(5, 2) not null default 25,
  quality_weight numeric(5, 2) not null default 25,
  technical_impact_weight numeric(5, 2) not null default 30,
  complexity_weight numeric(5, 2) not null default 10,
  consistency_weight numeric(5, 2) not null default 10,
  locked boolean not null default false,
  created_at timestamptz not null default now(),
  constraint scoring_weights_sum_100 check (
    work_quantity_weight + quality_weight + technical_impact_weight + complexity_weight + consistency_weight = 100
  ),
  unique (project_id, version)
);

create table if not exists organisations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  description text not null default '',
  planned_developer_count integer not null check (planned_developer_count >= 0),
  participation_period text not null,
  contact_person text,
  wallet_address text,
  created_at timestamptz not null default now(),
  unique (project_id, name)
);

create table if not exists developers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  organisation_id uuid not null references organisations(id) on delete cascade,
  developer_code text not null,
  full_name text not null,
  job_role text not null,
  wallet_address text,
  wallet_verification_status text not null default 'NOT VERIFIED',
  override_reason text,
  created_at timestamptz not null default now(),
  unique (project_id, developer_code)
);

create table if not exists developer_contributions (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid not null unique references developers(id) on delete cascade,
  work_description text not null,
  modules_developed text not null default '',
  features_implemented text not null default '',
  responsibilities text not null default '',
  start_date date,
  end_date date,
  estimated_hours numeric(10, 2) not null default 0,
  contribution_level text not null check (
    contribution_level in ('ACTIVE CONTRIBUTOR', 'MODERATE CONTRIBUTOR', 'LIMITED PARTICIPATION')
  ),
  evidence_urls jsonb not null default '[]'::jsonb,
  internal_notes text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists contribution_assessments (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid not null unique references developers(id) on delete cascade,
  scoring_model_id uuid references scoring_models(id),
  work_quantity numeric(5, 2) not null check (work_quantity between 0 and 100),
  quality numeric(5, 2) not null check (quality between 0 and 100),
  technical_impact numeric(5, 2) not null check (technical_impact between 0 and 100),
  complexity numeric(5, 2) not null check (complexity between 0 and 100),
  consistency numeric(5, 2) not null check (consistency between 0 and 100),
  final_score numeric(7, 4) not null,
  reviewer_name text not null,
  reviewer_comments text not null default '',
  approval_status text not null default 'PENDING' check (approval_status in ('PENDING', 'APPROVED', 'MANUAL_REVIEW_REQUIRED')),
  zero_score_decision text,
  approved_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists distribution_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  version integer not null,
  manifest_json jsonb not null,
  manifest_hash text not null,
  status text not null default 'FROZEN' check (status in ('FROZEN', 'FUNDED', 'APPROVED', 'EXECUTING', 'COMPLETED', 'CANCELLED')),
  contract_address text,
  onchain_distribution_id text,
  approved_by text not null,
  approved_at timestamptz not null default now(),
  unique (project_id, version)
);

create table if not exists organisation_allocations (
  id uuid primary key default gen_random_uuid(),
  distribution_version_id uuid not null references distribution_versions(id) on delete cascade,
  organisation_id uuid not null references organisations(id) on delete cascade,
  developer_count integer not null,
  total_score numeric(12, 4) not null,
  share_percentage numeric(8, 4) not null,
  allocation_accounting_minor bigint not null,
  allocation_token_minor numeric(78, 0) not null
);

create table if not exists developer_allocations (
  id uuid primary key default gen_random_uuid(),
  distribution_version_id uuid not null references distribution_versions(id) on delete cascade,
  developer_id uuid not null references developers(id) on delete cascade,
  organisation_id uuid not null references organisations(id) on delete cascade,
  recipient_wallet text not null,
  contribution_score numeric(7, 4) not null,
  allocation_accounting_minor bigint not null,
  allocation_token_minor numeric(78, 0) not null,
  payment_status text not null default 'READY FOR PAYMENT',
  tx_hash text,
  paid_at timestamptz
);

create table if not exists wallet_verifications (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid not null references developers(id) on delete cascade,
  wallet_address text not null,
  nonce text not null unique,
  message_text text not null,
  signature text,
  status text not null default 'VERIFICATION PENDING',
  expires_at timestamptz not null,
  verified_at timestamptz
);

create table if not exists blockchain_transactions (
  id uuid primary key default gen_random_uuid(),
  distribution_version_id uuid references distribution_versions(id) on delete set null,
  tx_type text not null,
  tx_hash text not null unique,
  network text not null default 'sepolia',
  chain_id integer not null default 11155111,
  from_address text not null,
  to_address text,
  status text not null default 'PENDING',
  block_number bigint,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete cascade,
  actor text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_orgs_project on organisations(project_id);
create index if not exists idx_devs_org on developers(organisation_id);
create index if not exists idx_dev_alloc_version on developer_allocations(distribution_version_id);
create index if not exists idx_audit_project on audit_logs(project_id, created_at desc);

alter table projects enable row level security;
alter table organisations enable row level security;
alter table developers enable row level security;
alter table contribution_assessments enable row level security;
alter table distribution_versions enable row level security;
alter table developer_allocations enable row level security;
alter table wallet_verifications enable row level security;
alter table blockchain_transactions enable row level security;
alter table audit_logs enable row level security;

create policy "Authenticated read access" on projects for select to authenticated using (true);
create policy "Service role full access" on projects for all to service_role using (true) with check (true);

create table if not exists auto_distributions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  total_funding_minor bigint not null check (total_funding_minor > 0),
  total_allocated_minor bigint not null check (total_allocated_minor >= 0),
  remaining_balance_minor bigint not null check (remaining_balance_minor >= 0),
  total_contribution_score numeric(12, 4) not null default 0,
  allocation_status text not null default 'ALLOCATED_OFFCHAIN',
  created_at timestamptz not null default now()
);

create table if not exists auto_distribution_items (
  id uuid primary key default gen_random_uuid(),
  distribution_id uuid not null references auto_distributions(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  organisation_id uuid not null references organisations(id) on delete cascade,
  organisation_name text not null,
  developer_id uuid not null references developers(id) on delete cascade,
  developer_name text not null,
  contribution_score numeric(7, 4) not null,
  share_percentage numeric(8, 4) not null,
  allocated_amount_minor bigint not null check (allocated_amount_minor >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_auto_dist_project on auto_distributions(project_id, created_at desc);
create index if not exists idx_auto_dist_items_dist on auto_distribution_items(distribution_id);
alter table auto_distributions enable row level security;
alter table auto_distribution_items enable row level security;

-- AI Assistant Conversations (Shared between Gemini Investigator & Floating AI Chatbot)
create table if not exists ai_conversations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete set null,
  owner_email text not null default 'local-organiser',
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references ai_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  page_context text,
  navigation_target text,
  error_text text,
  created_at timestamptz not null default now()
);

-- Feature 1: Money Trail Replay
create table if not exists funding_investigations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete set null,
  project_name text not null,
  funding_source_name text not null,
  source_wallet_address text not null default '',
  treasury_wallet_address text not null default '',
  accounting_currency text not null default 'INR',
  offchain_funding_minor bigint not null default 0,
  funding_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists funding_trail_transactions (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references funding_investigations(id) on delete cascade,
  stage text not null,
  sender_label text not null,
  sender_address text not null default '',
  receiver_label text not null,
  receiver_address text not null default '',
  amount_display text not null,
  amount_minor bigint not null default 0,
  currency text not null default 'INR',
  tx_date text not null default '',
  tx_hash text not null default '',
  provenance text not null check (provenance in ('ON-CHAIN VERIFIED', 'SOURCE VERIFIED', 'INFERRED', 'UNVERIFIED')),
  evidence_note text not null default '',
  created_at timestamptz not null default now()
);

-- Feature 2: Dependency Rescue Radar
create table if not exists dependency_investigations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete set null,
  project_name text not null,
  repository_url text not null default '',
  ecosystem text not null default 'npm',
  manifest_name text not null default '',
  weights_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists dependency_nodes (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references dependency_investigations(id) on delete cascade,
  package_name text not null,
  ecosystem text not null,
  version text not null default '',
  is_direct boolean not null default true,
  downstream_dependents integer,
  latest_version text,
  last_release_at text,
  advisory_count integer,
  repository_url text,
  evidence_source text not null default 'Manual Manifest',
  retrieved_at timestamptz
);

create table if not exists dependency_edges (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references dependency_investigations(id) on delete cascade,
  source_package text not null,
  target_package text not null
);

create table if not exists dependency_assessments (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references dependency_investigations(id) on delete cascade,
  node_id uuid not null references dependency_nodes(id) on delete cascade,
  criticality_score numeric(6, 2),
  radar_tier text not null check (radar_tier in ('CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'INSUFFICIENT DATA')),
  funding_target_minor bigint not null default 0,
  known_confirmed_funding_minor bigint not null default 0,
  estimated_funding_minor bigint not null default 0,
  reasons_json jsonb not null default '[]'::jsonb,
  missing_fields_json jsonb not null default '[]'::jsonb
);

-- Feature 3: What If? Ecosystem Failure Simulator
create table if not exists scenario_simulations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete set null,
  scenario_name text not null,
  scenario_type text not null,
  assumptions_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists scenario_results (
  id uuid primary key default gen_random_uuid(),
  simulation_id uuid not null references scenario_simulations(id) on delete cascade,
  baseline_json jsonb not null,
  simulated_json jsonb not null,
  ai_explanation text
);

create index if not exists idx_ai_conv_owner on ai_conversations(owner_email, updated_at desc);
create index if not exists idx_ai_msg_conv on ai_messages(conversation_id, created_at asc);
create index if not exists idx_trail_inv on funding_trail_transactions(investigation_id);
create index if not exists idx_dep_nodes_inv on dependency_nodes(investigation_id);
create index if not exists idx_sim_proj on scenario_simulations(project_id, created_at desc);

alter table ai_conversations enable row level security;
alter table ai_messages enable row level security;
alter table funding_investigations enable row level security;
alter table funding_trail_transactions enable row level security;
alter table dependency_investigations enable row level security;
alter table dependency_nodes enable row level security;
alter table dependency_edges enable row level security;
alter table dependency_assessments enable row level security;
alter table scenario_simulations enable row level security;
alter table scenario_results enable row level security;


