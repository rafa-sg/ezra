import { WorkflowError } from "../workflow";
import { ErrorProveedor, supabase, type Solicitar } from "./adaptadores";
import { leerConexion, solicitar as solicitarReal } from "./conexiones";
import { auditar, transaccion } from "./db";
import { archivarEnvioDeOtroDestino, leerEvento, marcarSpotmi, type Evento } from "./eventos";
import { sha256 } from "./huella";
import { leerBytesMedio, leerMedio } from "./medios";
import { canonico } from "./modelo";
import { conSesion, mapearPropuesta, rpc } from "./spotmi-propuestas";

export const spotmiPuedePublicar = () => {
  const c = leerConexion("spotmi");
  return c.capacidades.includes("publicar_eventos") && !c.configFaltante.length;
};

/** Aviso que acompaña a una portada generada con IA: va en la descripción pública del evento. */
export const AVISO_PORTADA_IA = "Imagen ilustrativa generada con IA; no es el afiche oficial del evento.";
const PERMISO_IA = "Imagen ilustrativa generada con IA por Ezrá (sin derechos de terceros).";

/**
 * Portada que puede salir a Spotmi: JPEG, PNG o WebP de hasta 5 MB y
 *  - una imagen oficial confirmada con permiso, o
 *  - una referencia IA, sólo si el propietario aceptó el aviso (`aceptarIA`). Sin esa aceptación
 *    el evento se publica sin portada. El hash incluye la portada, su permiso y si es IA.
 */
export function portadaPublicable(event: Evento, opciones: { aceptarIA?: boolean } = {}) {
  const ia = event.imagenTipo === "ia";
  const media = !event.imagenMedioId ? null
    : ia ? (opciones.aceptarIA ? leerMedio(event.imagenMedioId) : null)
    : event.imagenConfirmada ? leerMedio(event.imagenMedioId) : null;
  if (media && !ia && (media.generado || media.procedencia.origen === "ia"))
    throw new WorkflowError("Esta imagen fue generada con IA: publícala aceptando el aviso de imagen IA.", 422);
  const permiso = ia ? PERMISO_IA : event.imagenPermiso;
  const extension = media ? ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as Record<string, string>)[media.mime] : null;
  if (media && (!extension || media.bytes > 5 * 1024 * 1024 || !permiso.trim()))
    throw new WorkflowError("La portada debe tener permiso confirmado y ser JPEG, PNG o WebP de hasta 5 MB.", 422);
  return { media, extension: extension ?? null, ia: Boolean(media && ia), permiso };
}
export function preparePublication(event: Evento, opciones: { aceptarIA?: boolean } = {}) {
  const proposal = mapearPropuesta(event);
  const { media, extension, ia, permiso } = portadaPublicable(event, opciones);
  if (ia) proposal.datos.descripcion = [proposal.datos.descripcion, AVISO_PORTADA_IA].filter(Boolean).join("\n\n").slice(0, 5000);
  const accountId = leerConexion("spotmi").identidad?.id;
  const content = { ...proposal, cuenta: accountId, fecha_fin: event.fechaFin, portada: media ? { sha256: media.sha256, permiso, ...(ia ? { ia: true } : {}) } : null };
  return { content, media, extension, key: `ezra-publicar-${event.id}-${sha256(canonico(content))}` };
}

/** Sube una portada al bucket con ruta inmutable por contenido y cuenta (un reintento no sobrescribe). */
export async function subirPortada(request: Solicitar, access: string, coverPath: string, mime: string, bytes: Buffer) {
  let response: Response;
  try {
    response = await request(`${supabase()}/storage/v1/object/eventos/${coverPath}`, {
      method: "POST",
      headers: { apikey: process.env.SPOTMI_SUPABASE_ANON_KEY!, Authorization: `Bearer ${access}`, "Content-Type": mime, "x-upsert": "false" },
      body: new Uint8Array(bytes), redirect: "error", signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new WorkflowError("No se confirmó la subida de la portada. Reintenta la misma publicación.", 504);
  }
  const data = await response.json().catch(() => ({})) as { error?: string; statusCode?: string };
  const duplicate = (response.status === 400 || response.status === 409) && data.error === "Duplicate";
  if (!response.ok && !duplicate) {
    if (response.status === 401) throw new ErrorProveedor("La sesión editorial venció.", "vencido", 401);
    throw new WorkflowError("Spotmi rechazó la portada. Verifica el permiso de almacenamiento y reintenta.", 422);
  }
}

/**
 * Pone la portada confirmada a un evento que Ezra ya publicó en Spotmi y que allí no tiene imagen.
 * Spotmi sólo cambia la imagen: título, fecha y verificación quedan igual, y nunca reemplaza una portada.
 */
export async function addCoverToSpotmi(
  id: string,
  authorization: { confirmation: string; actor: string; aceptarIA?: boolean },
  request: Solicitar = solicitarReal,
) {
  if (authorization.confirmation !== "PORTADA" || !authorization.actor)
    throw new WorkflowError("Escribe PORTADA para autorizar esta imagen en Spotmi.", 422);
  if (!spotmiPuedePublicar())
    throw new WorkflowError("La publicación directa no está habilitada. Verifica la cuenta editorial en Conexiones.", 409);
  const identity = leerConexion("spotmi").identidad?.id ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(identity)) throw new WorkflowError("Verifica la identidad de la cuenta editorial en Conexiones.", 409);
  const event = leerEvento(id);
  if (event.spotmiEstado !== "aceptado" || !event.spotmiPropuestaId)
    throw new WorkflowError("Publica primero el evento en Spotmi; después puedes agregar su portada.", 409);
  if (event.estado !== "aprobado")
    throw new WorkflowError("Aprueba el evento (con su imagen confirmada) antes de enviar la portada.", 409);
  const { media, extension, ia, permiso } = portadaPublicable(event, { aceptarIA: authorization.aceptarIA });
  if (!media || !extension)
    throw new WorkflowError(event.imagenTipo === "ia"
      ? "Es una imagen generada con IA: acepta el aviso de imagen IA para enviarla."
      : "Confirma el permiso de la imagen en el evento antes de enviarla a Spotmi.", 422);
  const propuesta = event.spotmiPropuestaId;
  const key = `ezra-portada-${event.id}-${sha256(canonico({ propuesta, portada: media.sha256, permiso, cuenta: identity, ...(ia ? { ia: true } : {}) }))}`;
  auditar("evento.spotmi.autorizar_portada", id, { actor: authorization.actor, huella: key, ia });
  const bytes = await leerBytesMedio(media);
  const result = await conSesion(async (access) => {
    const estado = await rpc(request, access, "ezra_estado_propuesta", { propuesta });
    if (typeof estado.evento !== "string")
      throw new WorkflowError("Spotmi no tiene un evento publicado para este envío.", 409);
    const coverPath = `ezra/${identity}/${media.sha256}.${extension}`;
    await subirPortada(request, access, coverPath, media.mime, bytes);
    return rpc(request, access, "ezra_actualizar_portada", { evento: estado.evento, portada_ruta: coverPath, clave: key });
  }, request);
  if (result.estado !== "aplicada" || typeof result.portada !== "string")
    throw new WorkflowError("Spotmi no confirmó la portada. Reintenta: no se duplicará.", 502);
  auditar("evento.spotmi.portada", id, { actor: authorization.actor, evento: result.evento, portada: result.portada, huella: key });
  return leerEvento(id);
}

export async function publishEventToSpotmi(
  id: string,
  authorization: { revision: number; confirmation: string; actor: string; aceptarIA?: boolean },
  request: Solicitar = solicitarReal,
) {
  if (authorization.confirmation !== "PUBLICAR" || !authorization.actor)
    throw new WorkflowError("Escribe PUBLICAR para autorizar esta versión en Spotmi.", 422);
  if (!spotmiPuedePublicar())
    throw new WorkflowError("La publicación directa no está habilitada. Verifica la migración y el permiso de la cuenta editorial en Conexiones.", 409);
  if (!/^[0-9a-f-]{36}$/i.test(leerConexion("spotmi").identidad?.id ?? ""))
    throw new WorkflowError("Verifica la identidad de la cuenta editorial en Conexiones.", 409);
  const prepared = transaccion(() => {
    archivarEnvioDeOtroDestino(id);
    const event = leerEvento(id);
    if (event.revision !== authorization.revision)
      throw new WorkflowError("El evento cambió. Recarga y revisa la versión antes de publicar.", 409);
    if (event.spotmiPropuestaId)
      throw new WorkflowError("Este evento ya se envió a Spotmi. Consulta su estado; no se volverá a publicar.", 409);
    if (event.spotmiClave && !event.spotmiClave.startsWith("ezra-publicar-"))
      throw new WorkflowError("Hay una propuesta sin confirmar. Resuelve ese envío antes de publicar.", 409);
    const result = preparePublication(event, { aceptarIA: authorization.aceptarIA });
    if (event.spotmiClave && event.spotmiClave !== result.key)
      throw new WorkflowError("La versión no coincide con la publicación iniciada.", 409);
    if (!event.spotmiClave) marcarSpotmi(id, { clave: result.key });
    auditar("evento.spotmi.autorizar_publicacion", id, { actor: authorization.actor, revision: authorization.revision, huella: result.key, portadaIA: Boolean(result.content.portada && "ia" in result.content.portada) });
    return result;
  });
  const bytes = prepared.media ? await leerBytesMedio(prepared.media) : null;
  const result = await conSesion(async (access) => {
    // La ruta es inmutable por contenido y cuenta. Un reintento no sobrescribe fotos.
    const identity = leerConexion("spotmi").identidad?.id;
    if (identity !== prepared.content.cuenta)
      throw new WorkflowError("La cuenta editorial cambió después de la autorización. Recupera la conexión original para confirmar el envío.", 409);
    const coverPath = prepared.media ? `ezra/${identity}/${prepared.media.sha256}.${prepared.extension}` : null;
    if (bytes && coverPath) await subirPortada(request, access, coverPath, prepared.media!.mime, bytes);
    return rpc(request, access, "ezra_publicar_evento", {
      datos: prepared.content.datos, fuente_url: prepared.content.fuente_url,
      clave: prepared.key, fecha_fin: prepared.content.fecha_fin, portada_ruta: coverPath,
    });
  }, request);
  if (result.estado === "hidden")
    throw new WorkflowError("El evento ya existe pero Spotmi lo ocultó. Revisa su moderación en Spotmi; no se volverá a publicar desde este reintento.", 409);
  if (result.estado !== "approved" || typeof result.id !== "string" || typeof result.evento !== "string")
    throw new WorkflowError("Spotmi no confirmó la publicación. Reintenta la misma versión para consultar el resultado sin duplicarla.", 502);
  auditar("evento.spotmi.publicado", id, { actor: authorization.actor, propuesta: result.id, evento: result.evento, huella: prepared.key });
  return marcarSpotmi(id, { estado: "aceptado", propuestaId: result.id });
}
