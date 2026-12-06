-- Ejecutar despues de actualizacion-07.sql.
begin;

-- El nombre, logo y pie web siguen siendo publicos; los detalles de empresa
-- solo pueden consultarlos usuarios autorizados.
drop policy if exists config_select on public.configuracion;
create policy config_select on public.configuracion for select to anon, authenticated
  using (id <> 'empresa_detalles' or public.es_autorizado());

create or replace function public.guardar_configuracion_empresa(config_publica jsonb, detalles jsonb)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.tiene_permiso('empresa_editar') then
    raise exception 'No tienes permiso para modificar la empresa';
  end if;
  if jsonb_typeof(config_publica) is distinct from 'object'
     or jsonb_typeof(detalles) is distinct from 'object' then
    raise exception 'La configuración de empresa no es válida';
  end if;
  insert into public.configuracion(id, datos, actualizado_en)
    values ('empresa', config_publica, now()), ('empresa_detalles', detalles, now())
    on conflict (id) do update set datos = excluded.datos, actualizado_en = excluded.actualizado_en;
end $$;

revoke all on function public.guardar_configuracion_empresa(jsonb, jsonb) from public, anon;
grant execute on function public.guardar_configuracion_empresa(jsonb, jsonb) to authenticated;
commit;
