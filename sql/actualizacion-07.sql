-- Ejecutar despues de actualizacion-06.sql.
begin;

create or replace function public.actualizar_nombre_propio(nuevo_nombre text)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  nombre_limpio text := regexp_replace(nuevo_nombre, '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
  if auth.uid() is null or not public.es_autorizado() then
    raise exception 'Se requiere una cuenta autorizada';
  end if;
  if nombre_limpio is null or char_length(nombre_limpio) < 1 or char_length(nombre_limpio) > 100 then
    raise exception 'El nombre debe tener entre 1 y 100 caracteres';
  end if;
  update public.perfiles set nombre = nombre_limpio where id = auth.uid();
  if not found then
    raise exception 'No se encontró el perfil';
  end if;
  return nombre_limpio;
end $$;

revoke all on function public.actualizar_nombre_propio(text) from public, anon;
grant execute on function public.actualizar_nombre_propio(text) to authenticated;
commit;
