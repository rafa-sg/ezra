import { WorkflowError } from "../workflow";
import { supabase, type Solicitar } from "./adaptadores";
import { leerConexion, solicitar as solicitarReal } from "./conexiones";
import { auditar } from "./db";
import { buscarDuplicado, crearEvento, leerEvento, listarEventos, marcarSpotmi, referenciasLocales, type CategoriaEvento, type Evento } from "./eventos";
import { sha256 } from "./huella";
import { leerBytesMedio } from "./medios";
import { canonico } from "./modelo";
import { AVISO_PORTADA_IA, portadaPublicable, spotmiPuedePublicar, subirPortada } from "./spotmi-publicacion";
import { conSesion, rpc } from "./spotmi-propuestas";
import { diaLocal } from "./tiempo";

/**
 * Eventos que ya están en la web de Spotmi: se traen a Ezrá para completarlos (imagen e información)
 * y se actualizan en su lugar. Nunca se borra ni se duplica un evento de la web.
 */
type EventoWeb = {
  id: string;
  title: string;
  description: string | null;
  date: string;
  end_date: string | null;
  time_of_day: string | null;
  venue: string | null;
  municipality: string | null;
  department: string | null;
  category: string | null;
  price_from: number | null;
  website: string | null;
  source_id: string | null;
  source_url: string | null;
  cover_image_url: string | null;
};

/** Día del evento en la web: las importaciones guardan medianoche UTC; Ezrá, la hora de El Salvador. */
export function diaWeb(fecha: string) {
  const d = new Date(fecha);
  return d.toISOString().endsWith("T00:00:00.000Z") ? d.toISOString().slice(0, 10) : diaLocal(d);
}
/** Hora local («19:30») → franja del día que acepta la web. */
export function franjaDelDia(hora: string | null) {
  if (!hora) return null;
  const h = Number(hora.slice(0, 2));
  return h < 12 ? "manana" : h < 18 ? "tarde" : "noche";
}

async function leerEventosWeb(request: Solicitar): Promise<EventoWeb[]> {
  const desde = new Date(Date.now() - 86_400_000).toISOString();
  const campos = "id,title,description,date,end_date,time_of_day,venue,municipality,department,category,price_from,website,source_id,source_url,cover_image_url";
  return conSesion(async (acceso) => {
    const url = `${supabase()}/rest/v1/events?select=${campos}&is_verified=eq.true&or=(date.gte.${desde},end_date.gte.${desde})&order=date.asc&limit=200`;
    const r = await request(url, { headers: { apikey: process.env.SPOTMI_SUPABASE_ANON_KEY!, Authorization: `Bearer ${acceso}` }, redirect: "error", signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new WorkflowError("Spotmi no entregó la lista de eventos de la web.", 502);
    return (await r.json()) as EventoWeb[];
  }, request);
}

/**
 * «Traer eventos de Spotmi»: cada evento próximo de la web queda enlazado a un evento de Ezrá
 * (uno que ya existía con el mismo título y fecha, o uno nuevo «por revisar»). Los publicados por Ezrá
 * ya están enlazados y sólo se les anota el id de la web.
 */
export async function traerEventosDeSpotmi(actor: string, request: Solicitar = solicitarReal) {
  const web = await leerEventosWeb(request);
  const locales = listarEventos();
  const resultado = { nuevos: [] as string[], enlazados: [] as string[], yaEnlazados: 0 };
  for (const w of web) {
    if (locales.some((e) => e.spotmiEventoId === w.id)) {
      resultado.yaEnlazados++;
      continue;
    }
    const fecha = diaWeb(w.date);
    // Publicado por Ezrá: source_id «ezra:<propuesta>».
    const propio = w.source_id?.startsWith("ezra:") ? locales.find((e) => e.spotmiPropuestaId === w.source_id!.slice(5)) : null;
    const previo = propio ?? (() => {
      const r = buscarDuplicado({ titulo: w.title, fecha }, referenciasLocales());
      const e = r?.id ? locales.find((x) => x.id === r.id) : null;
      // Un evento local ya enviado a otro evento de la web no se reutiliza.
      return e && !e.spotmiEventoId && !e.spotmiPropuestaId ? e : null;
    })();
    if (previo) {
      marcarSpotmi(previo.id, { estado: "aceptado", eventoWeb: w.id });
      resultado.enlazados.push(previo.id);
      continue;
    }
    const nuevo = crearEvento({
      titulo: w.title.slice(0, 160),
      fecha,
      fechaFin: w.end_date ? diaWeb(w.end_date) : null,
      hora: null,
      lugar: w.venue ?? w.municipality ?? w.department ?? "",
      municipio: w.municipality ?? "",
      departamento: w.department ?? "",
      categoria: (w.category ?? "otro") as CategoriaEvento,
      precio: w.price_from ? `Desde $${w.price_from}` : null,
      boletosUrl: null,
      fuenteUrl: w.source_url || w.website || "https://spotmi.com.sv",
      confirmadoEn: {},
      sugerencias: {},
      descripcion: w.description ?? "",
      imagenUrl: null,
      notaVerificacion: "Traído de la web de Spotmi para completar su imagen e información.",
      granjaId: null,
      ejecucionId: null,
      origen: "importacion",
    });
    marcarSpotmi(nuevo.id, { estado: "aceptado", eventoWeb: w.id });
    resultado.nuevos.push(nuevo.id);
  }
  auditar("evento.spotmi.traer_web", "spotmi", { actor, web: web.length, nuevos: resultado.nuevos.length, enlazados: resultado.enlazados.length });
  return { ...resultado, web: web.length };
}

/** Datos que la web acepta actualizar (título y fecha no cambian: identifican al evento). */
export function datosActualizacion(e: Evento, ia: boolean) {
  const descripcion = [e.descripcion.trim(), [e.precio ? `Precio: ${e.precio}` : "", e.boletosUrl ? `Boletos: ${e.boletosUrl}` : ""].filter(Boolean).join("\n"), ia ? AVISO_PORTADA_IA : ""]
    .filter(Boolean).join("\n\n").slice(0, 5000);
  return {
    descripcion,
    franja: franjaDelDia(e.hora),
    lugar: e.lugar.trim() || null,
    municipio: e.municipio.trim() || null,
    departamento: e.departamento.trim() || null,
    categoria: e.categoria,
    precio_desde: e.precioDesde?.tipo === "desde" ? e.precioDesde.valor : e.precioDesde?.tipo === "gratis" ? 0 : null,
    boletos: e.boletosUrl,
    fecha_fin: e.fechaFin,
  };
}

/**
 * «Actualizar en Spotmi»: completa el evento de la web con la información aprobada en Ezrá y su
 * imagen (la IA sólo si el propietario aceptó el aviso). Nunca borra el evento; se puede repetir.
 */
export async function actualizarEnSpotmi(
  id: string,
  authorization: { confirmation: string; actor: string; aceptarIA?: boolean },
  request: Solicitar = solicitarReal,
) {
  if (authorization.confirmation !== "ACTUALIZAR" || !authorization.actor)
    throw new WorkflowError("Escribe ACTUALIZAR para autorizar el cambio en Spotmi.", 422);
  if (!spotmiPuedePublicar()) throw new WorkflowError("La publicación directa no está habilitada. Verifica la cuenta editorial en Conexiones.", 409);
  const identity = leerConexion("spotmi").identidad?.id ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(identity)) throw new WorkflowError("Verifica la identidad de la cuenta editorial en Conexiones.", 409);
  let e = leerEvento(id);
  if (e.spotmiEstado !== "aceptado") throw new WorkflowError("Este evento no está en la web de Spotmi.", 409);
  if (e.estado !== "aprobado") throw new WorkflowError("Aprueba el evento (con su imagen e información) antes de actualizarlo en Spotmi.", 409);
  const { media, extension, ia } = portadaPublicable(e, { aceptarIA: authorization.aceptarIA });
  const datos = datosActualizacion(e, ia);
  const bytes = media ? await leerBytesMedio(media) : null;
  const resultado = await conSesion(async (acceso) => {
    let web = e.spotmiEventoId;
    if (!web && e.spotmiPropuestaId) {
      const estado = await rpc(request, acceso, "ezra_estado_propuesta", { propuesta: e.spotmiPropuestaId });
      if (typeof estado.evento === "string") web = estado.evento;
    }
    if (!web || !/^[0-9a-f-]{36}$/i.test(web)) throw new WorkflowError("No se encontró el evento en la web. Usa «Traer eventos de Spotmi».", 409);
    if (web !== e.spotmiEventoId) e = marcarSpotmi(id, { eventoWeb: web });
    const coverPath = media ? `ezra/${identity}/${media.sha256}.${extension}` : null;
    const clave = `ezra-actualizar-${web}-${sha256(canonico({ web, datos, portada: coverPath, cuenta: identity }))}`;
    auditar("evento.spotmi.autorizar_actualizacion", id, { actor: authorization.actor, huella: clave, ia });
    if (bytes && coverPath) await subirPortada(request, acceso, coverPath, media!.mime, bytes);
    return rpc(request, acceso, "ezra_actualizar_evento", { evento: web, datos, portada_ruta: coverPath, clave });
  }, request);
  if (resultado.estado !== "aplicada") throw new WorkflowError("Spotmi no confirmó la actualización. Reintenta: no se duplicará.", 502);
  auditar("evento.spotmi.actualizado", id, { actor: authorization.actor, evento: resultado.evento, portada: resultado.portada ?? null });
  return leerEvento(id);
}
