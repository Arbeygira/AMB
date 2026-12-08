-- Ejecutar después de actualizacion-09.sql.
begin;

create or replace function public.guardar_informe(
  informe_id uuid, version_anterior timestamptz, informe_nombre text,
  informe_desde date, informe_hasta date, informe_formato text, informe_datos jsonb
)
returns table (id uuid, actualizado_en timestamptz)
language plpgsql security invoker
set search_path = public
set statement_timeout = '50s'
as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión para guardar el informe'; end if;
  if (informe_id is null) <> (version_anterior is null) then
    raise exception 'La versión del informe no es válida';
  end if;
  if informe_id is null then
    return query
      insert into public.informes_guardados(nombre, desde, hasta, formato_id, datos, creado_por)
      values(informe_nombre, informe_desde, informe_hasta, informe_formato, informe_datos, auth.uid())
      returning informes_guardados.id, informes_guardados.actualizado_en;
  else
    return query
      update public.informes_guardados as i
      set nombre = informe_nombre, desde = informe_desde, hasta = informe_hasta,
          formato_id = informe_formato, datos = informe_datos
      where i.id = informe_id and i.actualizado_en = version_anterior
      returning i.id, i.actualizado_en;
  end if;
end;
$$;

revoke all on function public.guardar_informe(uuid, timestamptz, text, date, date, text, jsonb) from public, anon;
grant execute on function public.guardar_informe(uuid, timestamptz, text, date, date, text, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
