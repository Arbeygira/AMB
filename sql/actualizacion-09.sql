-- Ejecutar después de actualizacion-08.sql.
begin;

create table if not exists public.permisos_edicion_historia (
  historia_id uuid not null references public.historias_clinicas(id) on delete cascade,
  usuario_id uuid not null references public.perfiles(id) on delete cascade,
  vence_en timestamptz not null,
  otorgado_por uuid not null references public.perfiles(id),
  primary key (historia_id, usuario_id)
);

alter table public.permisos_edicion_historia enable row level security;
revoke all on public.permisos_edicion_historia from anon, authenticated;
grant select on public.permisos_edicion_historia to authenticated;

drop policy if exists permisos_edicion_select on public.permisos_edicion_historia;
create policy permisos_edicion_select on public.permisos_edicion_historia for select to authenticated
  using (public.es_admin() or usuario_id = auth.uid());

create or replace function public.puede_editar_historia(historia uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or (
    public.tiene_permiso('historias_pdf') and exists (
      select 1 from public.permisos_edicion_historia
      where historia_id = historia and usuario_id = auth.uid() and vence_en > statement_timestamp()
    )
  );
$$;

create or replace function public.conceder_edicion_historia(historia uuid, destinatario uuid, horas integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede conceder permisos'; end if;
  if horas is null or horas < 1 or horas > 720 then
    raise exception 'La duración debe estar entre 1 y 720 horas';
  end if;
  if not exists (
    select 1 from public.perfiles p join public.roles r on r.id = p.rol
    where p.id = destinatario and p.rol not in ('admin', 'pendiente')
      and r.permisos->'historias_pdf' = 'true'::jsonb
  ) then raise exception 'El usuario debe estar autorizado para consultar historias'; end if;
  insert into public.permisos_edicion_historia(historia_id, usuario_id, vence_en, otorgado_por)
    values(historia, destinatario, statement_timestamp() + make_interval(hours => horas), auth.uid())
  on conflict (historia_id, usuario_id) do update
    set vence_en = excluded.vence_en, otorgado_por = excluded.otorgado_por;
end;
$$;

create or replace function public.revocar_edicion_historia(historia uuid, destinatario uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo el administrador puede revocar permisos'; end if;
  delete from public.permisos_edicion_historia where historia_id = historia and usuario_id = destinatario;
end;
$$;

revoke all on function public.puede_editar_historia(uuid) from public, anon;
revoke all on function public.conceder_edicion_historia(uuid, uuid, integer) from public, anon;
revoke all on function public.revocar_edicion_historia(uuid, uuid) from public, anon;
grant execute on function public.puede_editar_historia(uuid) to authenticated;
grant execute on function public.conceder_edicion_historia(uuid, uuid, integer) to authenticated;
grant execute on function public.revocar_edicion_historia(uuid, uuid) to authenticated;

drop policy if exists historias_update on public.historias_clinicas;
revoke update on public.historias_clinicas from authenticated;
grant update (datos, paciente_nombre, paciente_documento, actualizado_en) on public.historias_clinicas to authenticated;
create policy historias_update on public.historias_clinicas for update to authenticated
  using (public.puede_editar_historia(id))
  with check (public.puede_editar_historia(id));

commit;
