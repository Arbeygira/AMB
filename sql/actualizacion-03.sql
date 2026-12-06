-- Ejecutar despues de actualizacion-02.sql.
begin;

create table if not exists public.roles (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{0,63}$'),
  nombre text not null check (length(trim(nombre)) > 0),
  permisos jsonb not null default '{}'::jsonb,
  constraint permisos_validos check (
    jsonb_typeof(permisos) = 'object'
    and permisos - array['historias_crear','historias_pdf','formatos_editar','empresa_editar']::text[] = '{}'::jsonb
    and (not permisos ? 'historias_crear' or jsonb_typeof(permisos->'historias_crear') = 'boolean')
    and (not permisos ? 'historias_pdf' or jsonb_typeof(permisos->'historias_pdf') = 'boolean')
    and (not permisos ? 'formatos_editar' or jsonb_typeof(permisos->'formatos_editar') = 'boolean')
    and (not permisos ? 'empresa_editar' or jsonb_typeof(permisos->'empresa_editar') = 'boolean')
    and (permisos->'historias_crear' is distinct from 'true'::jsonb or permisos->'historias_pdf' is not distinct from 'true'::jsonb)
  )
);
insert into public.roles (id, nombre, permisos) values
  ('admin', 'Administrador', '{}'),
  ('profesional', 'Profesional', '{"historias_crear":true,"historias_pdf":true}'),
  ('pendiente', 'Pendiente (sin acceso)', '{}')
on conflict (id) do nothing;

alter table public.perfiles drop constraint if exists perfiles_rol_check;
alter table public.perfiles drop constraint if exists perfiles_rol_fkey;
alter table public.perfiles add constraint perfiles_rol_fkey
  foreign key (rol) references public.roles(id) on delete restrict;
alter table public.perfiles alter column rol set default 'pendiente';

create or replace function public.tiene_permiso(permiso text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfiles p join public.roles r on r.id = p.rol
    where p.id = auth.uid() and p.rol <> 'pendiente'
      and (p.rol = 'admin' or r.permisos->permiso = 'true'::jsonb)
  );
$$;
create or replace function public.es_autorizado() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and rol <> 'pendiente');
$$;

-- El bootstrap inicial ya termino: ninguna cuenta nueva obtiene admin.
create or replace function public.manejar_nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles(id, email, nombre, rol)
  values(new.id, new.email, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email,'@',1)), 'pendiente');
  return new;
end;
$$;

create or replace function public.proteger_rol_propio() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.id = auth.uid() and old.rol is distinct from new.rol then
    raise exception 'No puedes cambiar tu propio rol';
  end if;
  return new;
end;
$$;
drop trigger if exists proteger_rol_propio on public.perfiles;
create trigger proteger_rol_propio before update on public.perfiles
  for each row execute function public.proteger_rol_propio();

alter table public.roles enable row level security;
drop policy if exists roles_select on public.roles;
drop policy if exists roles_insert on public.roles;
drop policy if exists roles_update on public.roles;
drop policy if exists roles_delete on public.roles;
create policy roles_select on public.roles for select to authenticated
  using (public.es_autorizado());
create policy roles_insert on public.roles for insert to authenticated
  with check (public.es_admin() and id not in ('admin','profesional','pendiente'));
create policy roles_update on public.roles for update to authenticated
  using (public.es_admin() and id not in ('admin','pendiente'))
  with check (public.es_admin() and id not in ('admin','pendiente'));
create policy roles_delete on public.roles for delete to authenticated
  using (public.es_admin() and id not in ('admin','profesional','pendiente'));

drop policy if exists perfiles_select on public.perfiles;
create policy perfiles_select on public.perfiles for select to authenticated
  using (id = auth.uid() or public.es_admin());

drop policy if exists historias_autenticados on public.historias_clinicas;
drop policy if exists acceso_anon_historias on public.historias_clinicas;
drop policy if exists historias_select on public.historias_clinicas;
drop policy if exists historias_insert on public.historias_clinicas;
drop policy if exists historias_update on public.historias_clinicas;
drop policy if exists historias_delete on public.historias_clinicas;
create policy historias_select on public.historias_clinicas for select to authenticated
  using (public.tiene_permiso('historias_pdf'));
create policy historias_insert on public.historias_clinicas for insert to authenticated
  with check (public.tiene_permiso('historias_crear'));
create policy historias_update on public.historias_clinicas for update to authenticated
  using (public.es_admin()) with check (public.es_admin());
create policy historias_delete on public.historias_clinicas for delete to authenticated
  using (public.es_admin());

drop policy if exists formatos_select on public.formatos;
create policy formatos_select on public.formatos for select to authenticated
  using (public.es_autorizado());
drop policy if exists formatos_insert_admin on public.formatos;
drop policy if exists formatos_update_admin on public.formatos;
drop policy if exists formatos_delete_admin on public.formatos;
create policy formatos_insert_admin on public.formatos for insert to authenticated
  with check (public.tiene_permiso('formatos_editar'));
create policy formatos_update_admin on public.formatos for update to authenticated
  using (public.tiene_permiso('formatos_editar')) with check (public.tiene_permiso('formatos_editar'));
create policy formatos_delete_admin on public.formatos for delete to authenticated
  using (public.tiene_permiso('formatos_editar'));

drop policy if exists config_write on public.configuracion;
drop policy if exists config_insert on public.configuracion;
drop policy if exists config_update on public.configuracion;
create policy config_insert on public.configuracion for insert to authenticated
  with check (public.tiene_permiso('empresa_editar'));
create policy config_update on public.configuracion for update to authenticated
  using (public.tiene_permiso('empresa_editar')) with check (public.tiene_permiso('empresa_editar'));
commit;
