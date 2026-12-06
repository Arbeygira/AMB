-- Ejecutar despues de actualizacion-04.sql.
begin;

do $$
begin
  if exists (select 1 from public.roles where id = 'dueno') then
    raise exception 'Ya existe un rol con id dueno. Revisa ese rol antes de continuar.';
  end if;
end $$;

insert into public.roles (id, nombre, permisos)
values ('dueno', 'Dueño', '{"informes_ver":true}'::jsonb);

create table if not exists public.informes_guardados (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) > 0),
  desde date not null,
  hasta date not null check (hasta >= desde),
  formato_id text not null,
  datos jsonb not null default '{}'::jsonb check
    (jsonb_typeof(datos) = 'object' and octet_length(datos::text) <= 20971520),
  creado_por uuid references auth.users(id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

alter table public.informes_guardados enable row level security;
revoke update on public.informes_guardados from authenticated;
grant update (nombre, desde, hasta, formato_id, datos) on public.informes_guardados to authenticated;
create or replace function public.actualizar_fecha_informe() returns trigger
language plpgsql set search_path = public as $$
begin
  new.actualizado_en = clock_timestamp();
  return new;
end $$;
drop trigger if exists actualizar_fecha_informe on public.informes_guardados;
create trigger actualizar_fecha_informe before update on public.informes_guardados
  for each row execute function public.actualizar_fecha_informe();
drop policy if exists informes_guardados_select on public.informes_guardados;
drop policy if exists informes_guardados_insert on public.informes_guardados;
drop policy if exists informes_guardados_update on public.informes_guardados;
drop policy if exists informes_guardados_delete on public.informes_guardados;
create policy informes_guardados_select on public.informes_guardados for select to authenticated
  using (public.es_admin() or exists (select 1 from public.perfiles where id = auth.uid() and rol = 'dueno'));
create policy informes_guardados_insert on public.informes_guardados for insert to authenticated
  with check (creado_por = auth.uid() and (public.es_admin() or exists
    (select 1 from public.perfiles where id = auth.uid() and rol = 'dueno')));
create policy informes_guardados_update on public.informes_guardados for update to authenticated
  using (public.es_admin() or exists (select 1 from public.perfiles where id = auth.uid() and rol = 'dueno'))
  with check (public.es_admin() or exists (select 1 from public.perfiles where id = auth.uid() and rol = 'dueno'));
create policy informes_guardados_delete on public.informes_guardados for delete to authenticated
  using (public.es_admin() or exists (select 1 from public.perfiles where id = auth.uid() and rol = 'dueno'));
commit;
