-- Ejecutar despues de actualizacion-03.sql. No cambia los permisos de edicion de historias.
begin;
alter table public.roles drop constraint if exists permisos_validos;
alter table public.roles add constraint permisos_validos check (
  jsonb_typeof(permisos) = 'object'
  and permisos - array['historias_crear','historias_pdf','formatos_editar','empresa_editar','informes_ver','informes_editar']::text[] = '{}'::jsonb
  and (not permisos ? 'historias_crear' or jsonb_typeof(permisos->'historias_crear') = 'boolean')
  and (not permisos ? 'historias_pdf' or jsonb_typeof(permisos->'historias_pdf') = 'boolean')
  and (not permisos ? 'formatos_editar' or jsonb_typeof(permisos->'formatos_editar') = 'boolean')
  and (not permisos ? 'empresa_editar' or jsonb_typeof(permisos->'empresa_editar') = 'boolean')
  and (not permisos ? 'informes_ver' or jsonb_typeof(permisos->'informes_ver') = 'boolean')
  and (not permisos ? 'informes_editar' or jsonb_typeof(permisos->'informes_editar') = 'boolean')
  and (permisos->'historias_crear' is distinct from 'true'::jsonb or permisos->'historias_pdf' is not distinct from 'true'::jsonb)
  and (permisos->'informes_editar' is distinct from 'true'::jsonb or permisos->'informes_ver' is not distinct from 'true'::jsonb)
);

create table if not exists public.informes_formatos (
  id text primary key,
  layout jsonb not null,
  actualizado_en timestamptz not null default now()
);
alter table public.informes_formatos enable row level security;
drop policy if exists informes_formatos_select on public.informes_formatos;
drop policy if exists informes_formatos_insert on public.informes_formatos;
drop policy if exists informes_formatos_update on public.informes_formatos;
drop policy if exists informes_formatos_delete on public.informes_formatos;
create policy informes_formatos_select on public.informes_formatos for select to authenticated
  using (public.tiene_permiso('informes_ver'));
create policy informes_formatos_insert on public.informes_formatos for insert to authenticated
  with check (public.tiene_permiso('informes_editar'));
create policy informes_formatos_update on public.informes_formatos for update to authenticated
  using (public.tiene_permiso('informes_editar')) with check (public.tiene_permiso('informes_editar'));
create policy informes_formatos_delete on public.informes_formatos for delete to authenticated
  using (public.tiene_permiso('informes_editar'));

drop policy if exists historias_select on public.historias_clinicas;
create policy historias_select on public.historias_clinicas for select to authenticated
  using (public.tiene_permiso('historias_pdf') or public.tiene_permiso('informes_ver'));
create index if not exists idx_historias_fecha_consulta
  on public.historias_clinicas ((datos->>'fecha_consulta'));
commit;
