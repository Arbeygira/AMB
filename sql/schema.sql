-- =====================================================================
-- Esquema de base de datos para AMB · Historia Clínica
-- Ejecuta este script en Supabase: https://wrceouwlrkrlksqktbiy.supabase.co
-- Panel → SQL Editor → New query → pegar y Run
-- =====================================================================

-- Tabla de historias clínicas
create table if not exists public.historias_clinicas (
  id uuid primary key default gen_random_uuid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  paciente_nombre text,
  paciente_documento text,
  datos jsonb not null default '{}'::jsonb
);

-- Tabla de formatos (diseño del formulario editable)
create table if not exists public.formatos (
  id text primary key,
  layout jsonb not null,
  actualizado_en timestamptz not null default now()
);

-- Índice para búsquedas por documento
create index if not exists idx_historias_documento
  on public.historias_clinicas (paciente_documento);

-- ---------------------------------------------------------------------
-- Seguridad (RLS)
-- NOTA: estas políticas permiten acceso anónimo total para que la página
-- funcione desde GitHub Pages sin inicio de sesión. Cuando pases a
-- producción en Hostinger, se recomienda activar Supabase Auth y
-- restringir estas políticas a usuarios autenticados.
-- ---------------------------------------------------------------------
alter table public.historias_clinicas enable row level security;
alter table public.formatos enable row level security;

drop policy if exists "acceso_anon_historias" on public.historias_clinicas;
create policy "acceso_anon_historias"
  on public.historias_clinicas
  for all
  to anon
  using (true)
  with check (true);

drop policy if exists "acceso_anon_formatos" on public.formatos;
create policy "acceso_anon_formatos"
  on public.formatos
  for all
  to anon
  using (true)
  with check (true);
