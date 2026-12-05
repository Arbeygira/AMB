-- =====================================================================
-- ACTUALIZACIÓN 02: solo el administrador crea usuarios
-- Ejecutar en Supabase → SQL Editor → New query → pegar y Run
-- (Requiere haber ejecutado antes actualizacion-01.sql)
-- =====================================================================

-- 1. Nuevo rol 'pendiente': cuentas sin aprobar no acceden a nada
alter table public.perfiles drop constraint if exists perfiles_rol_check;
alter table public.perfiles add constraint perfiles_rol_check
  check (rol in ('admin', 'profesional', 'pendiente'));

-- 2. El trigger ahora deja a los nuevos usuarios en 'pendiente'
--    (el admin les asigna rol al crearlos desde la app)
create or replace function public.manejar_nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, email, nombre, rol)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    case when not exists (select 1 from public.perfiles) then 'admin' else 'pendiente' end
  );
  return new;
end;
$$;

-- 3. Función es_autorizado: solo admin o profesional (no 'pendiente')
create or replace function public.es_autorizado() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfiles
    where id = auth.uid() and rol in ('admin', 'profesional')
  );
$$;

-- 4. Historias y formatos: solo usuarios APROBADOS
drop policy if exists historias_autenticados on public.historias_clinicas;
create policy historias_autenticados on public.historias_clinicas
  for all to authenticated using (public.es_autorizado()) with check (public.es_autorizado());

drop policy if exists formatos_select on public.formatos;
create policy formatos_select on public.formatos
  for select to authenticated using (public.es_autorizado());
