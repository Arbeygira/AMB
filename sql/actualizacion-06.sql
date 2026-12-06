-- Impide dejar informes guardados sin su diseño. Ejecutar despues de actualizacion-05.sql.
begin;
create or replace function public.proteger_diseno_informe() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.id = old.id then
    return new;
  end if;
  if exists (select 1 from public.informes_guardados where formato_id = old.id) then
    raise exception 'Este diseño está asociado a informes guardados y no se puede eliminar ni cambiar su identificador';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists proteger_diseno_informe on public.informes_formatos;
create trigger proteger_diseno_informe before delete or update of id on public.informes_formatos
  for each row execute function public.proteger_diseno_informe();
commit;
