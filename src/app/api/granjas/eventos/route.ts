import { actualizarEnSpotmi, traerEventosDeSpotmi } from "@/lib/granjas/spotmi-web";
import { z } from "zod";
import { serverTiming } from "@/lib/server-timing";
import { summarizeEvent } from "@/lib/event-summary";
import { borrarEventosVencidos, filtrarEventos } from "@/lib/granjas/eventos";
import { administrador, propietario, cuerpo, errorApi } from "@/lib/granjas/api";
import { WorkflowError } from "@/lib/workflow";
import {
  aprobarEvento,
  autorizarImagen,
  descartarEvento,
  edicionEventoSchema,
  editarEvento,
  estadosVisibles,
  fichaTexto,
  listarEventos,
  categoriasEvento,
  confirmarImagen,
  departamentos,
  leerEvento,
  leerConfianzaDominios,
  crearEventoManual,
  enlaceManualSchema,
  referenciasLocales,
} from "@/lib/granjas/eventos";
import { clasificarFuente, confianzaDominiosSchema, dominiosConocidos } from "@/lib/granjas/confianza";
import { guardarAjuste } from "@/lib/granjas/ajustes";
import { candidatosDeRedes, cuentasSeguidasSchema, estadoLecturaRedes, guardarCuentasSeguidas, leerCuentasSeguidas } from "@/lib/granjas/redes";
import { contextoGranjaEventos } from "@/lib/granjas/completar-imagenes";
import { verificarCandidatos } from "@/lib/granjas/verificador";
import { eventosPublicosSpotmi } from "@/lib/granjas/spotmi-publico";
import { listarGranjas } from "@/lib/granjas/almacen";
import { completarImagenEvento } from "@/lib/granjas/completar-imagenes";
import { buscarMediosPublicacion, fotogramaDeVideo, guardarImagenOriginal, leerDatosAfiche, vincularPublicacion } from "@/lib/granjas/imagen-original";
import { estadoImagenesAstra, estadoImagenesIA, generarReferencia, ponerReferenciaSubida } from "@/lib/granjas/imagen-ia";
import { promptImagenEvento, revisarPrompt, textoParaModelo } from "@/lib/granjas/prompt-imagen";
import { importarEventos, MAX_IMPORTAR } from "@/lib/granjas/importar";
import { actualizarPropuestasPendientes, consultarEstadoSpotmi, enviarEventoASpotmi, spotmiPuedeProponer } from "@/lib/granjas/spotmi-propuestas";
import { addCoverToSpotmi, publishEventToSpotmi, spotmiPuedePublicar } from "@/lib/granjas/spotmi-publicacion";
import { descargarSegura, type MaterialFuente } from "@/lib/granjas/fuentes";
import { guardarMedio } from "@/lib/granjas/medios";
import { diaLocal, diaValido } from "@/lib/granjas/tiempo";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Astra (Codex) puede tardar hasta 4 minutos en crear una imagen de referencia.
export const maxDuration = 300;

const id = z.string().uuid();
const revision = z.number().int().positive();
const accion = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("aprobar"), id, revision }),
  z.object({ accion: z.literal("descartar"), id, revision, motivo: z.string().trim().min(3).max(300) }),
  z.object({ accion: z.literal("editar"), id, revision, datos: edicionEventoSchema }),
  z.object({
    accion: z.literal("imagen"),
    id,
    revision,
    url: z.string().url().max(1000).optional(),
    medioId: id.nullable().optional(),
    permiso: z.string().trim().max(500),
  }),
  z.object({ accion: z.literal("confirmar_imagen"), id, revision }),
  // Desde la interfaz solo valen los dominios permitidos de la granja (sin dominios extra).
  z.object({ accion: z.literal("importar"), eventos: z.array(z.unknown()).min(1).max(MAX_IMPORTAR) }),
  z.object({ accion: z.literal("buscar_imagen"), id }),
  // «Completar imágenes»: la interfaz recorre los eventos sin imagen de a uno y muestra el progreso.
  z.object({ accion: z.literal("completar_imagen"), id, ia: z.boolean().default(false) }),
  // «Buscar imagen original»: publicación de Instagram/Facebook del evento (solo vías autorizadas).
  z.object({ accion: z.literal("publicacion_buscar"), id, url: z.string().trim().min(10).max(2000), cuenta: z.string().trim().max(60).optional() }),
  z.object({ accion: z.literal("publicacion_vincular"), id, url: z.string().trim().min(10).max(2000) }),
  z.object({ accion: z.literal("fotograma"), id, videoUrl: z.string().url().max(2000), segundo: z.number().min(0).max(600) }),
  z.object({ accion: z.literal("imagen_original"), id, datos: z.unknown() }),
  z.object({ accion: z.literal("leer_afiche"), id, medioId: id }),
  // Imagen de referencia IA: ver el prompt armado, revisar uno editado y generar o regenerar.
  z.object({ accion: z.literal("referencia_prompt"), id, prompt: z.string().trim().max(2000).optional() }),
  // Referencia hecha en la app de Gemini y subida a mano (no usa la API ni el límite diario).
  z.object({ accion: z.literal("referencia_subida"), id, medioId: id }),
  z.object({
    accion: z.literal("generar_referencia"),
    id,
    prompt: z.string().trim().max(2000).optional(),
    forzar: z.boolean().default(false),
    regenerar: z.boolean().default(false),
    // «auto»: Gemini si tiene facturación; si no, Astra (Codex con ChatGPT).
    proveedor: z.enum(["gemini", "astra", "auto"]).default("gemini"),
  }),
  // «Pegar enlace»: un video o post (TikTok, Instagram…) con los datos escritos a mano. Ezra no abre ese enlace.
  z.object({ accion: z.literal("pegar_enlace"), datos: enlaceManualSchema }),
  z.object({ accion: z.literal("cuentas"), cuentas: cuentasSeguidasSchema }),
  z.object({ accion: z.literal("leer_redes") }),
  // Confianza por dominio: tipo y puntos que el propietario fija para cada sitio.
  z.object({ accion: z.literal("confianza_dominios"), dominios: confianzaDominiosSchema }),
  z.object({ accion: z.literal("enviar_spotmi"), id }),
  // `aceptarIA`: el propietario vio el aviso y acepta publicar la imagen generada con IA como portada.
  z.object({ accion: z.literal("publicar_spotmi"), id, revision, confirmation: z.literal("PUBLICAR"), aceptarIA: z.boolean().default(false) }),
  z.object({ accion: z.literal("portada_spotmi"), id, confirmation: z.literal("PORTADA"), aceptarIA: z.boolean().default(false) }),
  z.object({ accion: z.literal("borrar_vencidos"), confirmation: z.literal("BORRAR") }),
  // Eventos que ya están en la web: traerlos para completarlos y actualizarlos en su lugar.
  z.object({ accion: z.literal("traer_spotmi") }),
  z.object({ accion: z.literal("actualizar_spotmi"), id, confirmation: z.literal("ACTUALIZAR"), aceptarIA: z.boolean().default(false) }),
  z.object({ accion: z.literal("consultar_spotmi"), id: id.optional() }),
]);
const dia = z.string().refine(diaValido).nullable();
// Portadas y carteleras leídas durante un lote: se reutilizan 10 minutos para no releerlas por cada evento.
const lote = { creado: 0, portadas: new Map<string, string[]>(), listados: new Map<string, Promise<MaterialFuente[]>>() };
function cacheLote() {
  if (Date.now() - lote.creado > 10 * 60_000) Object.assign(lote, { creado: Date.now(), portadas: new Map(), listados: new Map() });
  return { portadas: lote.portadas, listados: lote.listados };
}

/** Dominios conocidos y los que aparecen en las fuentes, con su tipo y puntos actuales (y si los fijó el propietario). */
function tablaConfianza(lista: ReturnType<typeof listarEventos>) {
  const ajustes = leerConfianzaDominios();
  const vistos = new Map<string, number>();
  for (const e of lista) for (const f of e.fuentes) if (f.via === "web") vistos.set(f.dominio, (vistos.get(f.dominio) ?? 0) + 1);
  const dominios = [...new Set([...Object.keys(dominiosConocidos), ...Object.keys(ajustes), ...vistos.keys()])].filter(Boolean).sort();
  return dominios.map((d) => ({ ...clasificarFuente({ url: `https://${d}/`, via: "web" }, ajustes), dominio: d, propio: d in ajustes, eventos: vistos.get(d) ?? 0 }));
}
const sinImagenOficial = (e: { imagenTipo: string | null; imagenConfirmada: boolean }) => !e.imagenConfirmada && (e.imagenTipo === null || e.imagenTipo === "prensa" || e.imagenTipo === "ia");
export async function GET(request: Request) {
  const timing = serverTiming();
  const json = (body: unknown) => {
    timing.mark("prepare");
    const response = Response.json(body, { headers: { "Cache-Control": "no-store" } });
    timing.mark("serialize");
    response.headers.set("Server-Timing", timing.header());
    return response;
  };
  try {
    const access = await administrador("eventos", "leer", timing.mark);
    timing.mark("access");
    const p = new URL(request.url).searchParams;
    if (p.has("id")) {
      const evento = leerEvento(id.parse(p.get("id")));
      timing.mark("read");
      return json({ evento: { ...evento, ficha: fichaTexto(evento) } });
    }
    const estado = z.enum(estadosVisibles).nullable().catch(null).parse(p.get("estado"));
    const filtro = { estado, desde: dia.catch(null).parse(p.get("desde")), hasta: dia.catch(null).parse(p.get("hasta")) };
    const todos = listarEventos();
    timing.mark("read");
    const hoy = diaLocal(new Date());
    const eventos = filtrarEventos(todos, filtro);
    const conteo = Object.fromEntries(estadosVisibles.map((e) => [e, todos.filter((x) => x.estadoVisible === e).length]));
    return json(
      {
        eventos: p.get("vista") === "resumen" ? eventos.map(summarizeEvent) : eventos.map((e) => ({ ...e, ficha: fichaTexto(e) })),
        conteo,
        total: todos.length,
        spotmi: spotmiPuedeProponer(),
        spotmiPublicacion: access.equipo.rol === "propietario" && spotmiPuedePublicar(),
        // Pendientes de «Completar imágenes»: sin imagen, no descartados y que no han terminado.
        // Sin imagen oficial: sin imagen, o con foto de prensa o referencia IA sin confirmar (puede aparecer un afiche).
        sinImagen: todos.filter((e) => sinImagenOficial(e) && e.estado !== "descartado" && (!e.fecha || (e.fechaFin ?? e.fecha) >= hoy)).map((e) => e.id),
        categorias: categoriasEvento,
        departamentos,
        cuentas: leerCuentasSeguidas(),
        confianza: tablaConfianza(todos),
        lectura: estadoLecturaRedes(),
        imagenesIA: await estadoImagenesIA(),
        imagenesAstra: estadoImagenesAstra(),
      },
    );
  } catch (error) {
    return errorApi(error);
  }
}
export async function POST(request: Request) {
  try {
    await administrador("eventos", "escribir");
    const a = await cuerpo(request, accion, 600_000);
    if (a.accion === "publicar_spotmi") {
      const { usuario } = await propietario();
      return Response.json({ evento: await publishEventToSpotmi(a.id, { revision: a.revision, confirmation: a.confirmation, actor: usuario, aceptarIA: a.aceptarIA }) });
    }
    if (a.accion === "traer_spotmi") {
      const { usuario } = await propietario();
      return Response.json({ traidos: await traerEventosDeSpotmi(usuario) });
    }
    if (a.accion === "actualizar_spotmi") {
      const { usuario } = await propietario();
      return Response.json({ evento: await actualizarEnSpotmi(a.id, { confirmation: a.confirmation, actor: usuario, aceptarIA: a.aceptarIA }) });
    }
    if (a.accion === "borrar_vencidos") {
      const { usuario } = await propietario();
      return Response.json(borrarEventosVencidos(usuario));
    }
    if (a.accion === "portada_spotmi") {
      const { usuario } = await propietario();
      return Response.json({ evento: await addCoverToSpotmi(a.id, { confirmation: a.confirmation, actor: usuario, aceptarIA: a.aceptarIA }) });
    }
    if (a.accion === "aprobar") return Response.json({ evento: aprobarEvento(a.id, a.revision) });
    if (a.accion === "descartar") return Response.json({ evento: descartarEvento(a.id, a.revision, a.motivo) });
    if (a.accion === "editar") return Response.json({ evento: editarEvento(a.id, a.revision, a.datos) });
    if (a.accion === "imagen") {
      if (!a.url) return Response.json({ evento: autorizarImagen(a.id, a.revision, a.medioId ?? null, a.permiso) });
      const url = new URL(a.url);
      // Imagen oficial elegida por el propietario: https, sin redes privadas y como máximo 12 MB.
      const respuesta = await descargarSegura(url.toString(), [url.hostname], { limite: 12 * 1024 * 1024 });
      if (respuesta.estado >= 400) throw new WorkflowError(`La imagen respondió ${respuesta.estado}.`, 502);
      const medio = await guardarMedio(respuesta.cuerpo, {
        nombre: `Imagen oficial · ${url.hostname}`,
        procedencia: { origen: "subida", nota: `Descargada de ${url.toString().slice(0, 300)} con permiso anotado por el propietario.` },
        licencia: a.permiso,
        generado: false,
      });
      if (!medio.mime.startsWith("image/")) throw new WorkflowError("El enlace no es una imagen PNG, JPG o WebP.", 422);
      return Response.json({ evento: autorizarImagen(a.id, a.revision, medio.id, a.permiso) });
    }
    if (a.accion === "confirmar_imagen") return Response.json({ evento: confirmarImagen(a.id, a.revision) });
    if (a.accion === "importar") {
      const { detalle, ...resumen } = await importarEventos(a.eventos);
      return Response.json({ importacion: { ...resumen, duplicados: detalle.duplicados, descartados: detalle.descartados } });
    }
    if (a.accion === "buscar_imagen") {
      const e = leerEvento(a.id);
      if (e.imagenTipo === "afiche" || e.imagenConfirmada) throw new WorkflowError("Este evento ya tiene imagen oficial. Usa «Cambiar imagen» para reemplazarla.", 409);
      const r = await completarImagenEvento(e.id);
      if (r.estado === "sin_imagen" || r.estado === "ya_tenia") throw new WorkflowError(`No se encontró una imagen oficial válida${r.motivo ? `: ${r.motivo}` : "."}`, 422);
      return Response.json({ evento: leerEvento(e.id) });
    }
    if (a.accion === "completar_imagen") {
      const referenciaIA = a.ia
        ? async (x: string) => {
            // Sin Gemini con facturación, la imagen la hace Astra (Codex con ChatGPT) con el mismo prompt.
            const gemini = await estadoImagenesIA();
            const proveedor = gemini.activa && !gemini.aviso ? "gemini" : "astra";
            const r = await generarReferencia(x, { proveedor });
            return r.ok ? { ok: true as const, motivo: r.motivo } : { ok: false as const, motivo: r.motivo };
          }
        : null;
      const resultado = await completarImagenEvento(a.id, { ...cacheLote(), referenciaIA });
      return Response.json({ resultado, evento: leerEvento(a.id) });
    }
    if (a.accion === "publicacion_buscar") {
      leerEvento(a.id);
      return Response.json({ busqueda: await buscarMediosPublicacion(a.url, { cuenta: a.cuenta }) });
    }
    if (a.accion === "publicacion_vincular") return Response.json({ ...vincularPublicacion(a.id, a.url), evento: leerEvento(a.id) });
    if (a.accion === "fotograma") {
      // Solo videos que entregó la API de Meta (su CDN), nunca un enlace cualquiera.
      const host = new URL(a.videoUrl).hostname;
      if (!/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(host)) throw new WorkflowError("Solo se extraen fotogramas de videos entregados por la API de Meta.", 422);
      const e = leerEvento(a.id);
      const medio = await fotogramaDeVideo(a.videoUrl, a.segundo, `Fotograma · ${e.titulo}`);
      return Response.json({ medio: { id: medio.id, ancho: medio.ancho, alto: medio.alto } });
    }
    if (a.accion === "imagen_original") return Response.json({ evento: await guardarImagenOriginal(a.id, a.datos) });
    if (a.accion === "leer_afiche") return Response.json({ datos: await leerDatosAfiche(a.medioId, { granjaId: leerEvento(a.id).granjaId }) });
    if (a.accion === "referencia_prompt") {
      const e = leerEvento(a.id);
      const base = promptImagenEvento(e);
      return Response.json({ ...base, paraModelo: textoParaModelo(base), avisos: a.prompt ? revisarPrompt(a.prompt, e) : [] });
    }
    if (a.accion === "referencia_subida") return Response.json({ evento: ponerReferenciaSubida(a.id, a.medioId) });
    if (a.accion === "generar_referencia") {
      const gemini = a.proveedor === "auto" ? await estadoImagenesIA() : null;
      const proveedor = a.proveedor !== "auto" ? a.proveedor : gemini!.activa && !gemini!.aviso ? "gemini" : "astra";
      const r = await generarReferencia(a.id, { prompt: a.prompt, forzar: a.forzar, regenerar: a.regenerar, proveedor });
      if (!r.ok) throw new WorkflowError(r.motivo, "facturacion" in r && r.facturacion ? 402 : 422);
      return Response.json({ evento: leerEvento(a.id), resultado: r });
    }
    if (a.accion === "confianza_dominios") {
      guardarAjuste("confianza_dominios", confianzaDominiosSchema, a.dominios);
      return Response.json({ confianza: tablaConfianza(listarEventos()) });
    }
    if (a.accion === "pegar_enlace") return Response.json(crearEventoManual(a.datos));
    if (a.accion === "cuentas") return Response.json({ cuentas: guardarCuentasSeguidas(a.cuentas) });
    if (a.accion === "leer_redes") {
      // Lectura pedida por el propietario: mismas reglas que la búsqueda diaria (API oficial, Gemini con presupuesto, verificador).
      const granja = listarGranjas().find((g) => g.ajustes.purpose === "eventos_el_salvador" && g.estado === "activa");
      const hoy = diaLocal(new Date());
      const diasAdelante = granja?.ajustes.eventos?.diasAdelante ?? 60;
      const conocidos = referenciasLocales()
        .filter((r) => !r.fecha || (r.hasta ?? r.fecha) >= hoy)
        .map((r) => (r.fecha ? `${r.titulo} (${r.fecha})` : r.titulo));
      const { candidatos, resumen } = await candidatosDeRedes({ hoy, diasAdelante, conocidos, gemini: { granjaId: granja?.id ?? null } });
      const verificacion = candidatos.length
        ? await verificarCandidatos(
            candidatos,
            { hoy, diasAdelante, dominios: contextoGranjaEventos().dominios, restantes: 50, referencias: referenciasLocales(), granjaId: granja?.id ?? null, ejecucionId: null },
            { catalogoSpotmi: eventosPublicosSpotmi },
          )
        : null;
      return Response.json({ redes: resumen, verificacion: verificacion && { nuevos: verificacion.nuevos.length, duplicados: verificacion.duplicados.length, descartados: verificacion.descartados.length, conImagen: verificacion.conImagen } });
    }
    if (a.accion === "enviar_spotmi") return Response.json({ evento: await enviarEventoASpotmi(a.id) });
    if (a.id) return Response.json({ evento: await consultarEstadoSpotmi(a.id) });
    const pendientes = listarEventos({ estado: "propuesto" }).map((e) => e.id);
    return Response.json({ resultados: await actualizarPropuestasPendientes(pendientes) });
  } catch (error) {
    return errorApi(error);
  }
}
