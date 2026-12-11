-- Rapports d'intervention (demande Eau'pération Sanitaire, déc. 2026)
-- Un rapport = une intervention chez un client, avec rubriques, photos et pièces jointes.
create table if not exists public.intervention_reports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  report_number text not null,
  client_id uuid,
  client_name text,
  client_phone text,
  client_email text,
  site_address text,
  intervention_date date not null default current_date,
  start_time text,
  end_time text,
  technician text,
  intervention_type text,
  reason text,            -- motif de la demande
  findings text,          -- constat à l'arrivée
  work_done text,         -- travaux réalisés
  materials text,         -- matériel et fournitures
  result text,            -- résultat / état en fin d'intervention
  recommendations text,   -- préconisations, travaux à prévoir
  observations text,      -- remarques libres
  photos jsonb not null default '[]'::jsonb,       -- [{ url, path, caption }]
  attachments jsonb not null default '[]'::jsonb,  -- [{ url, path, name }]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists intervention_reports_company_idx
  on public.intervention_reports (company_id, intervention_date desc);

alter table public.intervention_reports enable row level security;

drop policy if exists select_own_company_intervention_reports on public.intervention_reports;
create policy select_own_company_intervention_reports on public.intervention_reports
  for select using (company_id in (select get_my_company_ids()));

drop policy if exists insert_own_company_intervention_reports on public.intervention_reports;
create policy insert_own_company_intervention_reports on public.intervention_reports
  for insert with check (company_id in (select get_my_company_ids()));

drop policy if exists update_own_company_intervention_reports on public.intervention_reports;
create policy update_own_company_intervention_reports on public.intervention_reports
  for update using (company_id in (select get_my_company_ids()))
  with check (company_id in (select get_my_company_ids()));

drop policy if exists delete_own_company_intervention_reports on public.intervention_reports;
create policy delete_own_company_intervention_reports on public.intervention_reports
  for delete using (company_id in (select get_my_company_ids()));

grant select, insert, update, delete on public.intervention_reports to authenticated;
