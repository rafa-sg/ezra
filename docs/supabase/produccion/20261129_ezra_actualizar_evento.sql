-- Ezrá · actualizar eventos que ya están en la web (imagen e información), sin borrarlos.
-- Proyecto: bvmzrmvrdbfpkdhwazgv (spotmi.com.sv). Requiere 20261127_ezra_produccion.sql.
--
-- · ezra_actualizar_evento(evento, datos, portada_ruta, clave): sólo la cuenta editorial con
--   permiso de publicación; sólo eventos verificados; título, fecha, verificación y origen no cambian.
--   La portada sólo se pone si el evento no tiene, o si la que tiene la subió Ezrá (carpeta eventos/ezra/).
-- · Recibo por clave (ezra_actualizaciones): repetir la misma clave no vuelve a aplicar nada.
-- · proteger_verificacion_evento: nueva excepción acotada a esta función (setting spotmi.ezra_actualizar).

create table if not exists public.ezra_actualizaciones (
  user_id uuid not null references auth.users(id),
  clave text not null,
  evento_id uuid not null,
  portada_url text,
  creado timestamptz not null default now(),
  primary key (user_id, clave)
);
alter table public.ezra_actualizaciones enable row level security;
revoke all on public.ezra_actualizaciones from anon, authenticated;

create or replace function public.ezra_actualizar_evento(evento uuid, datos jsonb, portada_ruta text, clave text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  receipt public.ezra_actualizaciones%rowtype;
  fila public.events%rowtype;
  host text;
  cover text;
  finish date;
  franja text := nullif(datos->>'franja', '');
  categoria text := nullif(datos->>'categoria', '');
  precio numeric;
begin
  if not public.ezra_puede_publicar() then
    raise exception 'La cuenta no tiene permiso de publicación directa.' using errcode = '42501';
  end if;
  if clave is null or clave !~ '^ezra-actualizar-[a-f0-9-]{36}-[a-f0-9]{64}$' then
    raise exception 'Falta la huella de la actualización autorizada.' using errcode = '22023';
  end if;
  if datos is null or jsonb_typeof(datos) <> 'object' then
    raise exception 'Faltan los datos del evento.' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ezra:' || auth.uid()::text, 0));
  select * into receipt from public.ezra_actualizaciones r where r.user_id = auth.uid() and r.clave = ezra_actualizar_evento.clave;
  if found then
    if receipt.evento_id <> evento then
      raise exception 'La clave ya corresponde a otro evento.' using errcode = '22023';
    end if;
    return jsonb_build_object('evento', receipt.evento_id, 'portada', receipt.portada_url, 'estado', 'aplicada');
  end if;
  if franja is not null and franja not in ('manana', 'tarde', 'noche', 'todo_el_dia') then
    raise exception 'Franja del día no válida.' using errcode = '22023';
  end if;
  if categoria is not null and categoria not in ('feria', 'gastronomia', 'cultura', 'deporte', 'religioso', 'musica', 'otro') then
    raise exception 'Categoría no válida.' using errcode = '22023';
  end if;
  if nullif(datos->>'precio_desde', '') is not null then
    if (datos->>'precio_desde') !~ '^\d{1,6}(\.\d{1,2})?$' then
      raise exception 'Precio no válido.' using errcode = '22023';
    end if;
    precio := (datos->>'precio_desde')::numeric;
  end if;
  if nullif(datos->>'boletos', '') is not null and (datos->>'boletos') !~ '^https://' then
    raise exception 'El enlace de boletos debe ser https.' using errcode = '22023';
  end if;
  select * into fila from public.events e where e.id = evento for update;
  if not found or not fila.is_verified then
    raise exception 'El evento no existe o no está publicado.' using errcode = 'P0002';
  end if;
  if nullif(datos->>'fecha_fin', '') is not null then
    if (datos->>'fecha_fin') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Fecha de cierre no válida.' using errcode = '22023';
    end if;
    finish := (datos->>'fecha_fin')::date;
    if finish < (fila.date at time zone 'America/El_Salvador')::date then
      raise exception 'La fecha final precede al inicio.' using errcode = '22023';
    end if;
  end if;
  select substring(worker_url from '^https://([a-z0-9.-]+)/') into host from public.analyzer_settings;
  if portada_ruta is not null then
    if portada_ruta !~ ('^ezra/' || auth.uid()::text || '/[a-f0-9]{64}\.(jpg|png|webp)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'eventos' and o.name = portada_ruta) then
      raise exception 'La portada no existe en la carpeta de esta cuenta.' using errcode = '22023';
    end if;
    if host is null then raise exception 'Falta el dominio de almacenamiento del proyecto.' using errcode = '22023'; end if;
    -- Nunca reemplaza una imagen que no subió Ezrá.
    if coalesce(btrim(fila.cover_image_url), '') <> ''
       and fila.cover_image_url not like 'https://' || host || '/storage/v1/object/public/eventos/ezra/%' then
      raise exception 'El evento ya tiene una portada que no es de Ezrá; no se reemplaza.' using errcode = '22023';
    end if;
    cover := 'https://' || host || '/storage/v1/object/public/eventos/' || portada_ruta;
  end if;
  perform set_config('spotmi.ezra_actualizar', evento::text, true);
  update public.events e set
    description = coalesce(nullif(btrim(datos->>'descripcion'), ''), e.description),
    time_of_day = coalesce(franja, e.time_of_day),
    venue = coalesce(nullif(btrim(datos->>'lugar'), ''), e.venue),
    municipality = coalesce(nullif(btrim(datos->>'municipio'), ''), e.municipality),
    department = coalesce(nullif(btrim(datos->>'departamento'), ''), e.department),
    category = coalesce(categoria, e.category),
    price_from = coalesce(precio, e.price_from),
    website = coalesce(nullif(datos->>'boletos', ''), e.website),
    end_date = coalesce(case when finish is not null then (finish::text || 'T23:59:59-06:00')::timestamptz end, e.end_date),
    cover_image_url = coalesce(cover, e.cover_image_url)
  where e.id = evento;
  perform set_config('spotmi.ezra_actualizar', '', true);
  if not exists (select 1 from public.events e where e.id = evento and e.is_verified
                 and (cover is null or e.cover_image_url = cover)) then
    raise exception 'Spotmi bloqueó la actualización.' using errcode = '42501';
  end if;
  insert into public.ezra_actualizaciones(user_id, clave, evento_id, portada_url)
    values (auth.uid(), clave, evento, cover);
  insert into public.admin_audit_logs(actor_id, action, entity_type, entity_id, changes)
    values (auth.uid(), 'ezra_evento_actualizado', 'evento', evento::text,
      jsonb_build_object('huella', clave, 'portada', cover, 'antes', jsonb_build_object(
        'description', fila.description, 'time_of_day', fila.time_of_day, 'venue', fila.venue,
        'municipality', fila.municipality, 'department', fila.department, 'category', fila.category,
        'price_from', fila.price_from, 'website', fila.website, 'end_date', fila.end_date,
        'cover_image_url', fila.cover_image_url)));
  return jsonb_build_object('evento', evento, 'portada', cover, 'estado', 'aplicada');
end;
$$;
revoke all on function public.ezra_actualizar_evento(uuid, jsonb, text, text) from public, anon;
grant execute on function public.ezra_actualizar_evento(uuid, jsonb, text, text) to authenticated;

create or replace function public.proteger_verificacion_evento()
returns trigger
language plpgsql
set search_path to 'public', 'pg_catalog'
as $function$
declare
  desde_el_panel boolean := current_user not in ('authenticated', 'anon');
  portada text;
  cambiado public.events;
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then
    return new;
  end if;
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if tg_op = 'INSERT' and desde_el_panel
     and public.ezra_puede_publicar()
     and new.source = 'official' and new.is_verified
     and new.source_id = 'ezra:' || current_setting('spotmi.ezra_publicacion', true)
     and exists (select 1 from public.event_proposals p
       where p.id::text = current_setting('spotmi.ezra_publicacion', true)
         and p.origin = 'ezra' and p.editorial_user_id = auth.uid() and p.status = 'pending') then
    new.verification_count := 0;
    return new;
  end if;

  if tg_op = 'UPDATE' and desde_el_panel
     and public.ezra_puede_publicar()
     and current_setting('spotmi.ezra_portada', true) = old.id::text then
    portada := new.cover_image_url;
    new := old;
    new.cover_image_url := portada;
    return new;
  end if;

  -- Ezrá · ezra_actualizar_evento: sólo estos campos; título, fecha, verificación y origen se conservan.
  if tg_op = 'UPDATE' and desde_el_panel
     and public.ezra_puede_publicar()
     and current_setting('spotmi.ezra_actualizar', true) = old.id::text then
    cambiado := new;
    new := old;
    new.description := cambiado.description;
    new.time_of_day := cambiado.time_of_day;
    new.venue := cambiado.venue;
    new.municipality := cambiado.municipality;
    new.department := cambiado.department;
    new.category := cambiado.category;
    new.price_from := cambiado.price_from;
    new.website := cambiado.website;
    new.end_date := cambiado.end_date;
    new.cover_image_url := cambiado.cover_image_url;
    return new;
  end if;

  if tg_op = 'INSERT'
     and desde_el_panel
     and current_setting('spotmi.evento_por_admin', true) = 'on'
     and public.puede_editar_contenido() then
    return new;
  end if;

  if tg_op = 'UPDATE' and desde_el_panel and public.puede_editar_contenido() then
    new.source := old.source;
    new.source_id := old.source_id;
    new.source_url := old.source_url;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.is_verified := false;
    new.source := 'community';
    new.source_id := null;
    new.source_url := null;
  else
    if new.is_verified and not old.is_verified then
      raise exception 'solo el equipo verifica eventos' using errcode = '42501';
    elsif old.is_verified then
      new.is_verified := false;
    end if;
    new.source := old.source;
    new.source_id := old.source_id;
    new.source_url := old.source_url;
  end if;
  return new;
end;
$function$;
