-- =====================================================================
-- ACTUALIZACIÓN 01: usuarios, roles, configuración de empresa y seguridad
-- Ejecutar en Supabase → SQL Editor → New query → pegar y Run
-- (Requiere haber ejecutado antes schema.sql)
-- =====================================================================

-- 1. Perfiles de usuario (rol: admin o profesional)
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nombre text,
  rol text not null default 'profesional' check (rol in ('admin', 'profesional')),
  creado_en timestamptz not null default now()
);

-- 2. Configuración de la empresa (nombre de la app, logo, etc.)
create table if not exists public.configuracion (
  id text primary key,
  datos jsonb not null default '{}'::jsonb,
  actualizado_en timestamptz not null default now()
);

-- 3. Función es_admin (security definer para evitar recursión en RLS)
create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and rol = 'admin');
$$;

-- 4. Trigger: crea el perfil al registrarse. EL PRIMER USUARIO SERÁ ADMIN.
create or replace function public.manejar_nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, email, nombre, rol)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    case when not exists (select 1 from public.perfiles) then 'admin' else 'profesional' end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.manejar_nuevo_usuario();

-- 5. RLS de perfiles y configuración
alter table public.perfiles enable row level security;
alter table public.configuracion enable row level security;

drop policy if exists perfiles_select on public.perfiles;
create policy perfiles_select on public.perfiles
  for select to authenticated using (true);

drop policy if exists perfiles_update_admin on public.perfiles;
create policy perfiles_update_admin on public.perfiles
  for update to authenticated using (public.es_admin()) with check (public.es_admin());

-- La configuración es visible sin iniciar sesión (logo/nombre en la pantalla de login)
drop policy if exists config_select on public.configuracion;
create policy config_select on public.configuracion
  for select to anon, authenticated using (true);

drop policy if exists config_write on public.configuracion;
create policy config_write on public.configuracion
  for all to authenticated using (public.es_admin()) with check (public.es_admin());

-- 6. Historias y formatos: SOLO usuarios autenticados (se elimina el acceso anónimo)
drop policy if exists "acceso_anon_historias" on public.historias_clinicas;
drop policy if exists "acceso_anon_formatos" on public.formatos;

drop policy if exists historias_autenticados on public.historias_clinicas;
create policy historias_autenticados on public.historias_clinicas
  for all to authenticated using (true) with check (true);

drop policy if exists formatos_select on public.formatos;
create policy formatos_select on public.formatos
  for select to authenticated using (true);

-- Solo administradores pueden modificar los formatos
drop policy if exists formatos_insert_admin on public.formatos;
create policy formatos_insert_admin on public.formatos
  for insert to authenticated with check (public.es_admin());

drop policy if exists formatos_update_admin on public.formatos;
create policy formatos_update_admin on public.formatos
  for update to authenticated using (public.es_admin()) with check (public.es_admin());

drop policy if exists formatos_delete_admin on public.formatos;
create policy formatos_delete_admin on public.formatos
  for delete to authenticated using (public.es_admin());
