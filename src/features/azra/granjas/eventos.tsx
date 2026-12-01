"use client";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as Imagen,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type { Evento, EstadoVisible } from "@/lib/granjas/eventos";
import type { EventSummary } from "@/lib/event-summary";
import { Pagination, usePagination } from "../pagination";
import { expiredInInbox, inboxEvents } from "@/lib/event-inbox";
import { Modal } from "../ui";
import { pedir } from "./cliente";
import { ListaPosts } from "./posts";
import { ConfianzaDominios, CuentasSeguir, PegarEnlace, type FilaConfianza } from "./eventos-redes";
import type { CuentasSeguidas, EstadoLectura } from "@/lib/granjas/redes";

import { EventCatalog } from "./event-catalog";
import { ImagenOriginal } from "./imagen-original";
import { FilaEvento, IndicadorConfianza } from "./eventos-lista";
import { EventDetailPreview } from "./event-detail-preview";
import { detailPrefetch } from "@/lib/detail-prefetch";
import { EventSearch } from "./event-search";
import { readRequest } from "@/lib/read-request";

type EventoVista = Evento & { ficha: string };
const normal = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
type Respuesta = {
  eventos: EventSummary[];
  conteo: Record<EstadoVisible, number>;
  total: number;
  spotmi: boolean;
  spotmiPublicacion: boolean;
  categorias: string[];
  departamentos: string[];
  sinImagen: string[];
  /** Vencidos que «Borrar eventos vencidos» puede borrar y los que conserva (enviados a Spotmi o con post). */
  vencidos?: { borrables: number; protegidos: number };
  cuentas: CuentasSeguidas;
  lectura: { instagram: EstadoLectura; facebook: EstadoLectura };
  confianza: FilaConfianza[];
  imagenesIA: EstadoIA;
  imagenesAstra: EstadoIA;
};
type EstadoIA = {
  activa: boolean;
  motivo: string;
  aviso: string;
  hoy: number;
  limite: number;
  modelo: string;
};
type ResultadoImagen = {
  id: string;
  titulo: string;
  estado: "afiche" | "ticketera" | "red" | "prensa" | "ia" | "sin_imagen" | "ya_tenia";
  motivo: string;
  boletos?: string;
};
type Lote = { total: number; hechos: ResultadoImagen[]; activo: boolean; ia?: boolean };
const estados: EstadoVisible[] = [
  "nuevo",
  "aprobado",
  "descartado",
  "propuesto",
  "aceptado",
  "subido_ig",
];
type Formulario = {
  titulo: string;
  fecha: string;
  fechaFin: string;
  hora: string;
  lugar: string;
  municipio: string;
  departamento: string;
  categoria: string;
  precio: string;
  boletosUrl: string;
  fuenteUrl: string;
  descripcion: string;
};
const aFormulario = (e: Evento): Formulario => ({
  titulo: e.titulo,
  fecha: e.fecha ?? "",
  fechaFin: e.fechaFin ?? "",
  hora: e.hora ?? "",
  lugar: e.lugar,
  municipio: e.municipio,
  departamento: e.departamento,
  categoria: e.categoria,
  precio: e.precio ?? "",
  boletosUrl: e.boletosUrl ?? "",
  fuenteUrl: e.fuenteUrl,
  descripcion: e.descripcion,
});
const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
const hoyLocal = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/El_Salvador" }).format(new Date());

/** Bandeja de eventos: propuestas o publicación directa con autorización de versión. */
export function SeccionEventos({
  g,
  fecha,
  locale,
}: {
  g: (clave: string) => string;
  fecha: (iso: string) => string;
  locale: string;
}) {
  const [datos, setDatos] = useState<Respuesta | null>(null);
  const [filtro, setFiltro] = useState<{
    estado: EstadoVisible | "";
    desde: string;
    hasta: string;
  }>({ estado: "", desde: "", hasta: "" });
  const [includeExpired, setIncludeExpired] = useState(false);
  const [today, setToday] = useState(hoyLocal);
  useEffect(() => {
    const timer = setInterval(() => setToday(hoyLocal()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [publication, setPublication] = useState<{ event: EventoVista; confirmation: string; aceptarIA: boolean } | null>(null);
  const [portada, setPortada] = useState<{ event: EventoVista; confirmation: string; aceptarIA: boolean } | null>(null);
  const [borrarVencidos, setBorrarVencidos] = useState<string | null>(null);
  const [actualizarWeb, setActualizarWeb] = useState<{ event: EventoVista; confirmation: string; aceptarIA: boolean } | null>(null);
  const [editando, setEditando] = useState<{ evento: EventoVista; form: Formulario } | null>(null);
  const [descartando, setDescartando] = useState<{ evento: EventoVista; motivo: string } | null>(
    null,
  );
  const [imagen, setImagen] = useState<{
    evento: EventoVista;
    url: string;
    permiso: string;
  } | null>(null);
  const [diaExportar, setDiaExportar] = useState(hoyLocal);
  const [pestana, setPestana] = useState<"bandeja" | "posts" | "catalogo">("bandeja");
  const archivo = useRef<HTMLInputElement>(null);
  type Importacion = {
    nuevos: number;
    duplicados: { titulo: string; de: string }[];
    descartados: { titulo: string; motivo: string }[];
    conImagen: number;
    conDatosPorConfirmar: number;
    invalidos: { posicion: number; motivo: string }[];
  };
  const [importacion, setImportacion] = useState<Importacion | null>(null);
  const [lote, setLote] = useState<Lote | null>(null);
  const [conIA, setConIA] = useState(false);
  // Cuántos eventos generar con IA en este lote (vacío = todos).
  const [cantidadIA, setCantidadIA] = useState("");
  // Panel lateral con la ficha completa y todas las acciones.
  const [abierto, setAbierto] = useState<string | null>(null);
  const [panelDetail, setPanelDetail] = useState<{
    id: string;
    source: Respuesta | null;
    event: EventoVista | null;
    error: string;
  } | null>(null);
  const details = useMemo(() => detailPrefetch<EventoVista>(async (id, signal) => {
    if (!datos) throw new Error("La bandeja todavía no está disponible.");
    return readRequest(`/api/granjas/eventos?id=${encodeURIComponent(id)}`, async (r) => {
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? `Error ${r.status}`);
      return data.evento as EventoVista;
    }, { signal });
  }), [datos]);
  useEffect(() => () => details.dispose(), [details]);
  useEffect(() => {
    if (!abierto) return;
    const { controller, promise } = details.take(abierto);
    promise
      .then((event) => {
        if (!controller.signal.aborted) setPanelDetail({ id: abierto, source: datos, event, error: "" });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setPanelDetail({ id: abierto, source: datos, event: null, error: error.message });
      });
    return () => controller.abort();
  }, [abierto, datos, details]);
  async function withEvent(id: string, action: (event: EventoVista) => void) {
    setOcupado(true);
    setError("");
    try {
      const { evento } = await pedir<{ evento: EventoVista }>(`/api/granjas/eventos?id=${encodeURIComponent(id)}`);
      action(evento);
    } catch (error) { setError((error as Error).message); }
    finally { setOcupado(false); }
  }
  // Editor del prompt de la imagen de referencia IA.
  const [prompt, setPrompt] = useState<{
    evento: EventoVista;
    texto: string;
    avisos: string[];
    forzar: boolean;
  } | null>(null);
  const archivoIA = useRef<HTMLInputElement>(null);
  // «Buscar imagen original» / «Subir o pegar captura» (panel aparte).
  const [original, setOriginal] = useState<{
    evento: EventoVista;
    modo: "buscar" | "captura";
  } | null>(null);
  const [geminiReference, setGeminiReference] = useState<{
    event: Pick<EventoVista, "id" | "titulo">;
    text: string;
    copied: boolean;
  } | null>(null);
  async function prepareGeminiReference(event: Pick<EventoVista, "id" | "titulo">) {
    setOcupado(true);
    setError("");
    try {
      const result = await pedir<{ paraModelo: string }>("/api/granjas/eventos", {
        accion: "referencia_prompt",
        id: event.id,
      });
      const text =
        result.paraModelo.replace("vertical 4:5", "horizontal 3:2") +
        " This is an AI-generated conceptual reference, not documentation of the actual event. Do not recreate a specific venue or imply confirmed performers, attendance or attractions. Generate an inviting editorial image with a clear focal subject and restrained, natural lighting.";
      setGeminiReference({ event, text, copied: false });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setOcupado(false);
    }
  }
  /** Copia el prompt armado (con «Avoid: …») para pegarlo en la app de Gemini. */
  async function copiarPrompt(e: EventoVista) {
    setError("");
    try {
      const r = await pedir<{ paraModelo: string }>("/api/granjas/eventos", {
        accion: "referencia_prompt",
        id: e.id,
      });
      await navigator.clipboard.writeText(r.paraModelo);
      setAviso(g("ev_ia_promptCopiado"));
    } catch (x) {
      setError((x as Error).message || g("ev_copiaFallo"));
    }
  }
  /** Sube la imagen hecha en la app de Gemini y la deja como referencia IA del evento. */
  async function subirReferencia(e: Pick<EventoVista, "id">, file: File) {
    setOcupado(true);
    setError("");
    try {
      const formulario = new FormData();
      formulario.set("archivo", file);
      formulario.set(
        "licencia",
        "Imagen de referencia generada con IA (app de Gemini, subida por ti)",
      );
      formulario.set("generado", "1");
      const r = await fetch("/api/granjas/medios", { method: "POST", body: formulario });
      const j = (await r.json().catch(() => ({}))) as { medio?: { id: string }; error?: string };
      if (!r.ok || !j.medio) throw new Error(j.error ?? g("ev_ia_subidaFallo"));
      await pedir("/api/granjas/eventos", {
        accion: "referencia_subida",
        id: e.id,
        medioId: j.medio.id,
      });
      setAviso(g("ev_ia_subida"));
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setOcupado(false);
      if (archivoIA.current) archivoIA.current.value = "";
      await cargar();
    }
  }
  async function abrirPrompt(e: EventoVista) {
    setError("");
    try {
      const r = await pedir<{ prompt: string }>("/api/granjas/eventos", {
        accion: "referencia_prompt",
        id: e.id,
      });
      setAbierto(null);
      setPrompt({ evento: e, texto: r.prompt, avisos: [], forzar: false });
    } catch (x) {
      setError((x as Error).message);
    }
  }
  // Filtro y orden por confianza (en el navegador: la lista ya viene filtrada por estado y fechas).
  const [cuidado, setCuidado] = useState(false);
  const [orden, setOrden] = useState<"fecha" | "confianza_baja" | "confianza_alta">("fecha");
  const [busqueda, setBusqueda] = useState("");
  const [searchReset, setSearchReset] = useState(0);
  const deferredSearch = useDeferredValue(busqueda);
  const detener = useRef(false);
  // «Detener» corta también la petición en curso (no espera a que termine la imagen actual).
  const cancelarLote = useRef<AbortController | null>(null);
  function detenerLote() {
    detener.current = true;
    cancelarLote.current?.abort();
    setLote((l) => (l ? { ...l, activo: false } : l));
  }
  /** Recorre de a uno los eventos sin imagen: cada paso es una petición, así se ve el progreso y se puede detener. */
  async function completarImagenes(ids: string[]) {
    detener.current = false;
    setError("");
    setLote({ total: ids.length, hechos: [], activo: true });
    for (const id of ids) {
      if (detener.current) break;
      let r: ResultadoImagen;
      try {
        cancelarLote.current = new AbortController();
        r = (
          await pedir<{ resultado: ResultadoImagen }>("/api/granjas/eventos", {
            accion: "completar_imagen",
            id,
            ia: conIA,
          }, { signal: cancelarLote.current.signal })
        ).resultado;
      } catch (e) {
        if (detener.current) break;
        r = {
          id,
          titulo: datos?.eventos.find((x) => x.id === id)?.titulo ?? id,
          estado: "sin_imagen",
          motivo: (e as Error).message,
        };
      }
      setLote((l) => (l ? { ...l, hechos: [...l.hechos, r] } : l));
    }
    setLote((l) => (l ? { ...l, activo: false } : l));
    await cargar();
  }
  /** «Completar imágenes con IA»: genera de una vez la imagen IA (con el prompt de cada evento) de los que no tienen imagen. */
  async function completarConIA(ids: string[]) {
    detener.current = false;
    setError("");
    setLote({ total: ids.length, hechos: [], activo: true, ia: true });
    for (const id of ids) {
      if (detener.current) break;
      const titulo = datos?.eventos.find((x) => x.id === id)?.titulo ?? id;
      let r: ResultadoImagen;
      try {
        cancelarLote.current = new AbortController();
        const respuesta = await pedir<{ resultado: { motivo: string } }>("/api/granjas/eventos", { accion: "generar_referencia", id, proveedor: "auto" }, { signal: cancelarLote.current.signal });
        r = { id, titulo, estado: "ia", motivo: respuesta.resultado.motivo };
      } catch (e) {
        if (detener.current) break;
        r = { id, titulo, estado: "sin_imagen", motivo: (e as Error).message };
      }
      setLote((l) => (l ? { ...l, hechos: [...l.hechos, r] } : l));
      // Cada imagen lista aparece en su tarjeta y los contadores bajan al momento.
      if (r.estado === "ia") void cargar();
    }
    setLote((l) => (l ? { ...l, activo: false } : l));
    await cargar();
  }
  async function importar(file: File) {
    setOcupado(true);
    setError("");
    setImportacion(null);
    try {
      let eventos: unknown;
      try {
        eventos = JSON.parse(await file.text());
      } catch {
        throw new Error(g("ev_imp_jsonInvalido"));
      }
      const lista = Array.isArray(eventos)
        ? eventos
        : (eventos as { eventos?: unknown[] })?.eventos;
      const r = await pedir<{ importacion: Importacion }>("/api/granjas/eventos", {
        accion: "importar",
        eventos: lista ?? [],
      });
      setImportacion(r.importacion);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
      if (archivo.current) archivo.current.value = "";
      await cargar();
    }
  }
  const consulta = pestana === "catalogo"
    ? "vista=resumen"
    : `vista=resumen&estado=${filtro.estado}&desde=${filtro.desde}&hasta=${filtro.hasta}`;
  const cargar = useCallback(async () => {
    setError("");
    try {
      setDatos(await pedir<Respuesta>(`/api/granjas/eventos?${consulta}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [consulta]);
  useEffect(() => {
    let vivo = true;
    const controller = new AbortController();
    readRequest(`/api/granjas/eventos?${consulta}`, async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error ?? `Error ${r.status}`);
        return data as Respuesta;
      }, { signal: controller.signal })
      .then((r) => vivo && setDatos(r))
      .catch((e) => vivo && setError((e as Error).message));
    return () => {
      vivo = false;
      controller.abort();
    };
  }, [consulta]);
  useEffect(() => {
    if (!aviso) return;
    const reloj = setTimeout(() => setAviso(""), 4000);
    return () => clearTimeout(reloj);
  }, [aviso]);
  async function accion(cuerpo: object, exito: string) {
    setOcupado(true);
    setError("");
    setAviso("");
    try {
      await pedir("/api/granjas/eventos", cuerpo);
      setAviso(exito);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setOcupado(false);
      await cargar();
    }
  }
  /** Trae los eventos que ya están en la web de Spotmi para completarlos aquí. */
  async function traerDeSpotmi() {
    setOcupado(true);
    setError("");
    try {
      const r = await pedir<{ traidos: { web: number; nuevos: string[]; enlazados: string[]; yaEnlazados: number } }>("/api/granjas/eventos", { accion: "traer_spotmi" });
      const t = r.traidos;
      setAviso(g("ev_traidosSpotmi").replace("{web}", String(t.web)).replace("{nuevos}", String(t.nuevos.length)).replace("{enlazados}", String(t.enlazados.length + t.yaEnlazados)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
      await cargar();
    }
  }
  async function copiar(e: EventoVista) {
    try {
      await navigator.clipboard.writeText(e.ficha);
      setAviso(g("ev_fichaCopiada"));
    } catch {
      setError(g("ev_copiaFallo"));
    }
  }
  const formats = useMemo(() => {
    const language = locale === "es" ? "es-SV" : "en-US";
    return {
      short: new Intl.DateTimeFormat(language, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
      hour: new Intl.DateTimeFormat(language, {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
      }),
      long: new Intl.DateTimeFormat(language, {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      }),
    };
  }, [locale]);
  const diaCorto = (dia: string) => formats.short.format(new Date(`${dia}T12:00:00Z`));
  const horaCorta = (hora: string) => formats.hour.format(new Date(`2000-01-01T${hora}:00Z`));
  const fechaLarga = (dia: string) => formats.long.format(new Date(`${dia}T12:00:00Z`));
  /** Organizador o dominio de la fuente (la cuenta si vino de una red). */
  const origenVisible = (e: EventoVista | EventSummary) => {
    if ("sourceAccount" in e) return e.sourceAccount || host(e.fuenteUrl);
    const f = e.fuentes.find((x) => x.url === e.fuenteUrl) ?? e.fuentes[0];
    return f?.cuenta || host(e.fuenteUrl);
  };
  const etiquetaImagen = (e: EventoVista | EventSummary) =>
    e.imagenTipo === "ia"
      ? g("ev_etiqueta_ia")
      : e.imagenTipo === "prensa"
        ? g("ev_etiqueta_prensa")
        : e.imagenMedioId && !e.imagenConfirmada
          ? `${g("ev_etiqueta_pendiente")}${e.imagenBaja ? ` · ${g("ev_etiqueta_baja")}` : ""}`
          : "";
  const dato = (e: EventoVista, campo: "fecha" | "hora" | "precio", valor: string | null) =>
    valor ? (
      <>
        {campo === "fecha" ? diaCorto(valor) : campo === "hora" ? horaCorta(valor) : valor}{" "}
        <small className="eg-confirmado">
          <Check size={12} aria-hidden="true" />{" "}
          {g(
            e.confirmadoEn[campo] === "propietario"
              ? "ev_confirmadoPropietario"
              : "ev_confirmadoFuente",
          )}
        </small>
      </>
    ) : (
      <>
        <span className="eg-por-confirmar">{g("ev_porConfirmar")}</span>
        {e.sugerencias[campo] && (
          <small className="ep-nota">
            {" "}
            · {g("ev_sugerido")}: {e.sugerencias[campo]} ({g("ev_sinConfirmarFuente")})
          </small>
        )}
      </>
    );
  const pestanas = (
    <div className="eg-pestanas" role="tablist" aria-label={g("ev_tab_bandeja")}>
      {(["bandeja", "posts", "catalogo"] as const).map((p) => (
        <button
          key={p}
          role="tab"
          aria-selected={pestana === p}
          className={pestana === p ? "eg-pestana-activa" : ""}
          onClick={() => {
            if (p !== pestana && (p === "catalogo" || pestana === "catalogo")) setDatos(null);
            setPestana(p);
          }}
        >
          {p === "catalogo"
            ? locale === "es"
              ? "Vista previa Spotmi"
              : "Spotmi preview"
            : g(`ev_tab_${p}`)}
        </button>
      ))}
    </div>
  );
  const visibles = useMemo(() => {
  if (!datos) return [];
  const textoBuscado = normal(deferredSearch.trim());
  const inbox = inboxEvents(datos.eventos, {
    today, includeExpired, search: deferredSearch, from: filtro.desde, until: filtro.hasta,
  });
  return inbox
    .filter((e) => !cuidado || e.confianza.puntos < 50)
    .filter(
      (e) =>
        !textoBuscado ||
        normal([e.titulo, e.lugar, e.municipio, e.departamento].filter(Boolean).join(" ")).includes(
          textoBuscado,
        ),
    )
    .sort((a, b) =>
      orden === "confianza_baja"
        ? a.confianza.puntos - b.confianza.puntos
        : orden === "confianza_alta"
          ? b.confianza.puntos - a.confianza.puntos
          : 0,
    );
  }, [datos, deferredSearch, today, includeExpired, filtro.desde, filtro.hasta, cuidado, orden]);
  const expiredCount = useMemo(() => datos?.eventos.filter((event) => expiredInInbox(event, today)).length ?? 0, [datos, today]);
  // El botón de borrar cuenta lo mismo que borra el servidor (no los protegidos).
  const deletableCount = datos?.vencidos?.borrables ?? 0;
  const protectedCount = datos?.vencidos?.protegidos ?? 0;
  const pagination = usePagination(visibles, JSON.stringify([filtro, deferredSearch, cuidado, orden, includeExpired, today]));
  if (pestana === "posts")
    return (
      <div className="eg-eventos">
        {pestanas}
        <ListaPosts g={g} fecha={fecha} />
      </div>
    );
  if (!datos)
    return (
      <div className="eg-eventos">
        {pestanas}
        {error ? <div role="alert">
          <p>{error}</p>
          <button type="button" className="ep-boton" onClick={() => void cargar()}>{locale === "es" ? "Reintentar" : "Retry"}</button>
        </div> : <p role="status">{g("cargando")}</p>}
      </div>
    );
  if (pestana === "catalogo")
    return (
      <div className="eg-eventos">
        {pestanas}
        <EventCatalog events={datos.eventos} locale={locale} g={g} />
      </div>
    );
  const currentDetail = panelDetail?.id === abierto && panelDetail.source === datos ? panelDetail : null;
  const enPanel = currentDetail?.event ?? null;
  const detailError = currentDetail?.error ?? "";
  const previewEvent = datos?.eventos.find((event) => event.id === abierto);
  return (
    <div className="eg-eventos">
      {pestanas}
      {error && (
        <p className="ep-alerta" role="alert">
          {error}
        </p>
      )}
      {aviso && (
        <p className="ep-aviso" role="status">
          {aviso}
        </p>
      )}
      {/* Barra de la bandeja: búsqueda, estado y orden a la vista; lo demás, plegado. */}
      <div className="ev-barra ev-barra-filtros" role="group" aria-label={g("ev_filtros")}>
        <label className="eg-campo ev-buscar">
          {g("ev_buscar")}
          <EventSearch
            key={searchReset}
            initialValue={busqueda}
            placeholder={g("ev_buscarAyuda")}
            onSearch={setBusqueda}
          />
        </label>
        <label className="eg-campo">
          {g("ev_estado")}
          <select
            value={filtro.estado}
            onChange={(e) => setFiltro({ ...filtro, estado: e.target.value as EstadoVisible | "" })}
          >
            <option value="">
              {g("ev_todos")} ({datos.total})
            </option>
            {estados.map((e) => (
              <option key={e} value={e}>
                {g(`ev_estado_${e}`)} ({datos.conteo[e] ?? 0})
              </option>
            ))}
          </select>
        </label>
        <label className="eg-campo">
          {g("ev_conf_orden")}
          <select value={orden} onChange={(e) => setOrden(e.target.value as typeof orden)}>
            <option value="fecha">{g("ev_conf_ordenFecha")}</option>
            <option value="confianza_baja">{g("ev_conf_ordenBaja")}</option>
            <option value="confianza_alta">{g("ev_conf_ordenAlta")}</option>
          </select>
        </label>
        <details
          className="ev-plegable"
          open={Boolean(filtro.desde || filtro.hasta || cuidado || includeExpired) || undefined}
        >
          <summary>
            {g("ev_masFiltros")}
            {[filtro.desde, filtro.hasta, cuidado, includeExpired].filter(Boolean).length
              ? ` · ${[filtro.desde, filtro.hasta, cuidado, includeExpired].filter(Boolean).length}`
              : ""}
          </summary>
          <div className="ev-plegable-cuerpo">
            <label className="eg-check">
              <input type="checkbox" checked={includeExpired} onChange={(e) => setIncludeExpired(e.target.checked)} />
              {g("ev_mostrarVencidos")} ({expiredCount})
            </label>
            <small>{g("ev_historialAyuda")}</small>
            <label className="eg-campo">
              {g("ev_desde")}
              <input
                type="date"
                value={filtro.desde}
                onChange={(e) => setFiltro({ ...filtro, desde: e.target.value })}
              />
            </label>
            <label className="eg-campo">
              {g("ev_hasta")}
              <input
                type="date"
                value={filtro.hasta}
                onChange={(e) => setFiltro({ ...filtro, hasta: e.target.value })}
              />
            </label>
            <label className="eg-check">
              <input
                type="checkbox"
                checked={cuidado}
                onChange={(e) => setCuidado(e.target.checked)}
              />
              {g("ev_conf_cuidado")} ({datos.eventos.filter((e) => e.confianza.puntos < 50).length})
            </label>
          </div>
        </details>
        <button
          className="ep-boton ep-texto"
          disabled={!filtro.estado && !filtro.desde && !filtro.hasta && !cuidado && !busqueda && !includeExpired}
          onClick={() => (
            setFiltro({ estado: "", desde: "", hasta: "" }),
            setIncludeExpired(false),
            setCuidado(false),
            setBusqueda(""),
            setSearchReset((value) => value + 1)
          )}
        >
          {g("ev_limpiar")}
        </button>
      </div>
      <div className="ev-barra ev-barra-acciones" role="group" aria-label={g("ev_acciones")}>
        <details className="ev-plegable">
          <summary>{g("ev_importarMenu")}</summary>
          <div className="ev-plegable-cuerpo">
            <PegarEnlace
              g={g}
              categorias={datos.categorias}
              departamentos={datos.departamentos}
              alTerminar={async (m) => {
                setAviso(m);
                await cargar();
              }}
            />
            <input
              ref={archivo}
              type="file"
              accept="application/json,.json"
              className="eg-oculto"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => e.target.files?.[0] && void importar(e.target.files[0])}
            />
            <button
              className="ep-boton"
              disabled={ocupado}
              onClick={() => archivo.current?.click()}
              title={g("ev_importarAyuda")}
            >
              <Upload size={15} />
              {g("ev_importar")}
            </button>
          </div>
        </details>
        {lote?.activo ? (
          <button className="ep-boton" onClick={detenerLote}>
            <X size={15} />
            {g("ev_img_detener")}
          </button>
        ) : (
          <>
            <button
              className="ep-boton"
              disabled={ocupado || !datos.sinImagen.length}
              onClick={() => void completarImagenes(datos.sinImagen)}
              title={g("ev_img_ayuda")}
            >
              <Imagen size={15} />
              {g("ev_img_completar")} ({datos.sinImagen.length})
            </button>
            {(() => {
              // Sólo los que no tienen ninguna imagen: la IA nunca reemplaza un afiche ni una foto.
              const sinNada = datos.sinImagen.filter((id) => !datos.eventos.find((x) => x.id === id)?.imagenTipo);
              const activa = datos.imagenesIA.activa || datos.imagenesAstra.activa;
              const pedidos = Math.round(Number(cantidadIA));
              const cuantos = cantidadIA.trim() && pedidos > 0 ? Math.min(pedidos, sinNada.length) : sinNada.length;
              return (
                <span className="ev-ia-cantidad">
                  <button
                    className="ep-boton ep-primario"
                    disabled={ocupado || Boolean(lote?.activo) || !sinNada.length || !activa}
                    onClick={() => void completarConIA(sinNada.slice(0, cuantos))}
                    title={activa ? g("ev_img_completarIAAyuda") : datos.imagenesAstra.motivo}
                  >
                    <Imagen size={15} />
                    {g("ev_img_completarIA")} ({cuantos}{cuantos < sinNada.length ? ` / ${sinNada.length}` : ""})
                  </button>
                  <label className="eg-campo ev-ia-cantidad-campo">
                    {g("ev_img_cantidad")}
                    <input
                      type="number"
                      min={1}
                      max={sinNada.length || 1}
                      step={1}
                      inputMode="numeric"
                      value={cantidadIA}
                      placeholder={g("ev_img_todos")}
                      disabled={Boolean(lote?.activo)}
                      onChange={(e) => setCantidadIA(e.target.value)}
                    />
                  </label>
                </span>
              );
            })()}
            {datos.spotmiPublicacion && (
              <button className="ep-boton" disabled={ocupado} onClick={() => void traerDeSpotmi()} title={g("ev_traerSpotmiAyuda")}>
                <Send size={15} />
                {g("ev_traerSpotmi")}
              </button>
            )}
            {deletableCount > 0 &&
              (borrarVencidos === null ? (
                <button
                  type="button"
                  className="ep-boton eg-peligro"
                  disabled={ocupado}
                  onClick={() => setBorrarVencidos("")}
                  title={protectedCount ? `${protectedCount} vencido(s) se conservan: enviados a Spotmi o con post de Instagram.` : undefined}
                >
                  {g("ev_borrarVencidos")} ({deletableCount})
                </button>
              ) : (
                <div className="ev-borrar-vencidos ev-ia-nota">
                  <p>{g("ev_borrarVencidosAviso")}</p>
                  <span className="ev-acciones">
                    <button
                      type="button"
                      className="ep-boton ev-boton-confirmar"
                      disabled={ocupado}
                      onClick={async () => {
                        if (await accion({ accion: "borrar_vencidos", confirmation: "BORRAR" }, g("ev_vencidosBorrados"))) setBorrarVencidos(null);
                      }}
                    >
                      {g("ev_confirmarBorrar").replace("{n}", String(deletableCount))}
                    </button>
                    <button type="button" className="ep-boton" disabled={ocupado} onClick={() => setBorrarVencidos(null)}>
                      {g("ev_cancelar")}
                    </button>
                  </span>
                </div>
              ))}
            {/* Sin Gemini con facturación, el lote genera con Astra (Codex) usando el mismo prompt. */}
            {(() => {
              const conGemini = datos.imagenesIA.activa && !datos.imagenesIA.aviso;
              const motor = conGemini ? datos.imagenesIA : datos.imagenesAstra;
              return (
                <>
                  <label className="eg-check" title={motor.activa ? g("ev_ia_loteAyuda") : motor.motivo}>
                    <input
                      type="checkbox"
                      checked={conIA && motor.activa}
                      disabled={!motor.activa}
                      onChange={(e) => setConIA(e.target.checked)}
                    />
                    {g("ev_ia_lote")} ({motor.limite === null ? `${motor.hoy} ${g("ev_ia_hoySinLimite")}` : `${motor.hoy}/${motor.limite}`})
                  </label>
                  {!conGemini && (
                    <p className="ev-ia-nota">
                      {motor.activa ? g("ev_ia_loteAstra") : `${g("ev_ia_titulo")}: ${motor.motivo}`}
                    </p>
                  )}
                </>
              );
            })()}
          </>
        )}
        {datos.spotmi && (datos.conteo.propuesto ?? 0) > 0 && (
          <button
            className="ep-boton"
            disabled={ocupado}
            onClick={() => void accion({ accion: "consultar_spotmi" }, g("ev_estadoActualizado"))}
          >
            <RefreshCw size={15} />
            {g("ev_actualizarSpotmi")}
          </button>
        )}
      </div>
      {/* Pie de la barra: conexión con Spotmi y cuántos eventos se ven. */}
      <div className="ev-pie">
          <span
            className={`ev-estado-spotmi ${datos.spotmi ? "ev-ok" : ""}`}
            title={g(datos.spotmi ? "ev_spotmiConectado" : "ev_spotmiNoConectado")}
          >
            <i aria-hidden="true" />
            {g(datos.spotmi ? "ev_spotmiCompacto_ok" : "ev_spotmiCompacto_no")}
          </span>
        <p className="ev-resumen" role="status">
          {visibles.length} {g("ev_deTotal")} {datos.eventos.length}
        </p>
      </div>
      {lote && (
        <div className="eg-bloque eg-lote" role="status" aria-live="polite">
          {lote.activo ? (
            <>
              <strong className="ev-lote-titulo">
                <span className="ev-spinner" aria-hidden="true" />
                {lote.ia ? g("ev_img_generando") : g("ev_img_buscando")} {Math.min(lote.hechos.length + 1, lote.total)} {lote.ia ? g("ev_img_de") : "/"} {lote.total}…
              </strong>
              <span className="ev-lote-barra">
                <progress max={lote.total} value={lote.hechos.length} />
                {/* La imagen en curso tarda 30–60 s: una onda muestra que sigue trabajando. */}
                <span className="ev-lote-onda" aria-hidden="true" />
              </span>
              {lote.ia && (
                <span className="ev-ia-nota">
                  ✓ {lote.hechos.filter((h) => h.estado === "ia").length} {g("ev_img_generadas")}
                  {lote.hechos.some((h) => h.estado !== "ia")
                    ? ` · ✗ ${lote.hechos.filter((h) => h.estado !== "ia").length} ${g("ev_img_fallaron")}`
                    : ""}
                  {` · ${lote.total - lote.hechos.length} ${g("ev_img_faltan")}`}
                </span>
              )}
            </>
          ) : (
            <>
              <strong>
                {g("ev_img_resumen")}:{" "}
                {
                  lote.hechos.filter((h) => h.estado === "afiche" || h.estado === "ticketera")
                    .length
                }{" "}
                {g("ev_img_oficiales")} · {lote.hechos.filter((h) => h.estado === "red").length}{" "}
                {g("ev_img_red")} · {lote.hechos.filter((h) => h.estado === "prensa").length}{" "}
                {g("ev_img_prensa")} · {lote.hechos.filter((h) => h.estado === "ia").length}{" "}
                {g("ev_img_ia")} · {lote.hechos.filter((h) => h.estado === "sin_imagen").length}{" "}
                {g("ev_img_sin")}
                {lote.hechos.length < lote.total
                  ? ` · ${lote.total - lote.hechos.length} ${g("ev_img_sinRevisar")}`
                  : ""}
              </strong>
              <p className="ep-nota">{g("ev_img_pendientes")}</p>
              {lote.hechos.some((h) => h.estado !== "ya_tenia") && (
                <details>
                  <summary>{g("ev_img_detalle")}</summary>
                  <ul className="eg-lista-importacion">
                    {lote.hechos
                      .filter((h) => h.estado !== "ya_tenia")
                      .map((h) => (
                        <li key={h.id}>
                          {h.titulo} → {g(`ev_img_estado_${h.estado}`)}
                          {h.motivo ? `: ${h.motivo}` : ""}
                          {h.boletos ? ` · ${g("ev_boletos")}: ${host(h.boletos)}` : ""}
                        </li>
                      ))}
                  </ul>
                </details>
              )}
              <button className="ep-boton ep-texto" onClick={() => setLote(null)}>
                {g("ev_cerrar")}
              </button>
            </>
          )}
        </div>
      )}
      {importacion && (
        <div className="eg-bloque" role="status">
          <strong>
            {g("ev_importado")}: {importacion.nuevos} {g("ev_imp_nuevos")} ·{" "}
            {importacion.duplicados.length} {g("ev_imp_duplicados")} ·{" "}
            {importacion.descartados.length} {g("ev_imp_descartados")} · {importacion.conImagen}{" "}
            {g("ev_imp_conImagen")} · {importacion.conDatosPorConfirmar} {g("ev_imp_porConfirmar")}
            {importacion.invalidos.length
              ? ` · ${importacion.invalidos.length} ${g("ev_imp_invalidos")}`
              : ""}
          </strong>
          {(importacion.duplicados.length > 0 ||
            importacion.descartados.length > 0 ||
            importacion.invalidos.length > 0) && (
            <ul className="eg-lista-importacion">
              {importacion.duplicados.map((d) => (
                <li key={`d-${d.titulo}`}>
                  {d.titulo} → {d.de}
                </li>
              ))}
              {importacion.descartados.map((d) => (
                <li key={`x-${d.titulo}`}>
                  {d.titulo} → {d.motivo}
                </li>
              ))}
              {importacion.invalidos.map((d) => (
                <li key={`i-${d.posicion}`}>
                  #{d.posicion} → {d.motivo}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!datos.total ? (
        <div className="ep-vacio">
          <h3>{g("ev_vacioFiltro")}</h3>
        </div>
      ) : !visibles.length ? (
        <p className="ep-nota">{g("ev_vacioFiltro")}</p>
      ) : (
        <ul className="ev-lista" aria-label={g("ev_tab_bandeja")}>
          {pagination.items.map((e) => {
            const sinImagen = !e.imagenMedioId || e.imagenTipo === "ia";
            const porConfirmar = (t: string) => <span className="ev-por-confirmar">{t}</span>;
            return (
              <FilaEvento
                key={e.id}
                g={g}
                evento={e}
                categoria={g(`ev_cat_${e.categoria}`)}
                fecha={
                  e.fecha ? (
                    <>
                      {fechaLarga(e.fecha)}
                      {e.fechaFin ? ` ${g("ev_al")} ${fechaLarga(e.fechaFin)}` : ""}
                      {e.hora ? ` · ${horaCorta(e.hora)}` : ""}
                    </>
                  ) : (
                    porConfirmar(g("ev_fechaPorConfirmar"))
                  )
                }
                lugar={
                  [e.lugar, e.municipio].filter(Boolean).join(" · ") ||
                  e.departamento ||
                  porConfirmar(g("ev_lugarPorConfirmar"))
                }
                origen={origenVisible(e)}
                notaImagen={etiquetaImagen(e) || null}
                precio={
                  !e.precioDesde
                    ? g("ev_precioPorConfirmar")
                    : e.precioDesde.tipo === "gratis"
                      ? g("ev_gratis")
                      : `${g("ev_desde")} $${Number.isInteger(e.precioDesde.valor) ? e.precioDesde.valor : e.precioDesde.valor.toFixed(2)}`
                }
                onRevisar={() => { setPanelDetail(null); setAbierto(e.id); }}
                onAnticipar={() => details.warm(e.id)}
                acciones={[
                  ...(e.estado === "nuevo"
                    ? [
                        {
                          clave: "aprobar",
                          etiqueta: g("ev_aprobar"),
                          deshabilitada: ocupado,
                          onClick: () =>
                            void accion(
                              { accion: "aprobar", id: e.id, revision: e.revision },
                              g("ev_estado_aprobado"),
                            ),
                        },
                      ]
                    : []),
                  ...(sinImagen
                    ? [
                        {
                          clave: "buscar",
                          etiqueta: g("ev_menu_buscarImagen"),
                          deshabilitada: ocupado,
                          onClick: () => void withEvent(e.id, (event) => setOriginal({ evento: event, modo: "buscar" })),
                        },
                        {
                          clave: "captura",
                          etiqueta: g("ev_menu_subirCaptura"),
                          deshabilitada: ocupado,
                          onClick: () => void withEvent(e.id, (event) => setOriginal({ evento: event, modo: "captura" })),
                        },
                        {
                          clave: "gemini",
                          etiqueta: g("ev_menu_referenciaGemini"),
                          deshabilitada: ocupado,
                          onClick: () => void prepareGeminiReference(e),
                        },
                      ]
                    : []),
                  ...(e.estado !== "descartado" && !e.spotmiPropuestaId
                    ? [
                        {
                          clave: "descartar",
                          etiqueta: g("ev_descartar"),
                          peligro: true,
                          deshabilitada: ocupado,
                          onClick: () => void withEvent(e.id, (event) => setDescartando({ evento: event, motivo: "" })),
                        },
                      ]
                    : []),
                ]}
              />
            );
          })}
        </ul>
      )}
      <Pagination pagination={pagination} locale={locale} />
      {/* Configuración de fuentes (cuentas a seguir y confianza por dominio), plegada. */}
      <details className="ev-plegable ev-configuracion">
        <summary>{g("ev_configFuentes")}</summary>
        <div className="ev-plegable-cuerpo ev-configuracion-cuerpo">
          <CuentasSeguir
            key={JSON.stringify(datos.cuentas)}
            g={g}
            cuentas={datos.cuentas}
            lectura={datos.lectura}
            alGuardar={cargar}
          />
          <ConfianzaDominios
            key={JSON.stringify(datos.confianza)}
            g={g}
            filas={datos.confianza}
            alGuardar={cargar}
          />
        </div>
      </details>
      <section className="eg-bloque">
        <h2 className="eg-subtitulo">{g("ev_exportar")}</h2>
        <p className="ep-nota">{g("ev_exportarAyuda")}</p>
        <div className="eg-formulario-linea">
          <label className="eg-campo">
            {g("ev_diaHallazgo")}
            <input
              type="date"
              value={diaExportar}
              onChange={(e) => setDiaExportar(e.target.value)}
            />
          </label>
          <a
            className="ep-boton"
            href={`/api/granjas/eventos/exportar?dia=${diaExportar}&formato=csv`}
          >
            <Download size={15} />
            {g("ev_csv")}
          </a>
          <a
            className="ep-boton"
            href={`/api/granjas/eventos/exportar?dia=${diaExportar}&formato=json`}
          >
            <Download size={15} />
            {g("ev_json")}
          </a>
        </div>
      </section>

      {original && (
        <ImagenOriginal
          key={`${original.evento.id}-${original.modo}`}
          evento={original.evento}
          modoInicial={original.modo}
          locale={locale}
          onCerrar={() => setOriginal(null)}
          onGuardado={async (m) => {
            setOriginal(null);
            setAviso(m);
            await cargar();
          }}
        />
      )}
      <Modal
        open={Boolean(geminiReference)}
        onClose={() => !ocupado && setGeminiReference(null)}
        label={locale === "es" ? "Referencia con Gemini" : "Gemini reference"}
        className="ep-modal"
        dismissOnBackdrop
      >
        {geminiReference && (
          <div className="eg-guia">
            <h2>{locale === "es" ? "Referencia con Gemini" : "Gemini reference"}</h2>
            <strong>{geminiReference.event.titulo}</strong>
            <p>
              {locale === "es"
                ? "Si ya revisaste las fuentes y no encontraste una imagen, copiá este prompt en Gemini, generá la referencia y subila aquí. No encontrar una imagen en Ezra no significa que no exista en otra fuente."
                : "If you checked the sources and found no image, paste this prompt into Gemini, generate a reference and upload it here. A missing image in Ezra does not prove none exists elsewhere."}
            </p>
            <label className="eg-campo">
              Prompt
              <textarea rows={8} readOnly value={geminiReference.text} />
            </label>
            <div className="ep-acciones">
              <button
                className="ep-boton ep-primario"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(geminiReference.text);
                    setGeminiReference({ ...geminiReference, copied: true });
                  } catch {
                    setError(g("ev_copiaFallo"));
                  }
                }}
              >
                <Copy size={15} />
                {geminiReference.copied
                  ? locale === "es"
                    ? "Copiado"
                    : "Copied"
                  : locale === "es"
                    ? "1. Copiar prompt"
                    : "1. Copy prompt"}
              </button>
              <a
                className="ep-boton"
                href="https://gemini.google.com/app"
                target="_blank"
                rel="noopener noreferrer"
              >
                {locale === "es" ? "2. Abrir Gemini ↗" : "2. Open Gemini ↗"}
              </a>
            </div>
            <label className="eg-campo">
              {locale === "es" ? "3. Subir la imagen generada" : "3. Upload generated image"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={ocupado}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (file) await subirReferencia(geminiReference.event, file);
                  event.target.value = "";
                }}
              />
            </label>
            {ocupado && <p role="status">{g("cargando")}</p>}
            {error && <p role="alert">{error}</p>}
            {aviso && <p role="status">{aviso}</p>}
            <p className="ep-nota">
              {locale === "es"
                ? "Se guarda como IA · referencia en la bandeja, nunca como foto oficial. No se envía a Spotmi ni a Instagram. Este flujo no llama a la API de Gemini."
                : "Saved as AI reference in the inbox, never as an official photo. Not sent to Spotmi or Instagram. This workflow does not call the Gemini API."}
            </p>
          </div>
        )}
      </Modal>
      <Modal
        open={Boolean(abierto)}
        onClose={() => setAbierto(null)}
        label={enPanel?.titulo ?? previewEvent?.titulo ?? g("ev_verMas")}
        className="ep-modal eg-panel-lateral"
        dismissOnBackdrop
      >
        {detailError && <p role="alert">{detailError}</p>}
        {!enPanel && !detailError && (
          <EventDetailPreview
            event={previewEvent}
            when={[previewEvent?.fecha ? diaCorto(previewEvent.fecha) : "", previewEvent?.hora ? horaCorta(previewEvent.hora) : ""].filter(Boolean).join(" · ")}
            loading={locale === "es" ? "Abriendo ficha…" : "Opening details…"}
          />
        )}
        {enPanel &&
          ((e) => (
            <div className={`eg-panel-evento eg-evento-${e.estadoVisible}`}>
              <div className="eg-evento-cabecera">
                <span className="ep-pill">{g(`ev_estado_${e.estadoVisible}`)}</span>
                <span className="eg-evento-categoria">{g(`ev_cat_${e.categoria}`)}</span>
                {e.origen !== "cazador" && e.origen !== "desconocido" && (
                  <span className="eg-evento-categoria">· {g(`ev_origen_${e.origen}`)}</span>
                )}
                {e.cambios.length > 0 && (
                  <span className="ep-pill eg-pill-actualizado">{g("ev_actualizado")}</span>
                )}
              </div>
              <h2 className="eg-panel-titulo">{e.titulo}</h2>
              {e.cambios.length > 0 && (
                <ul className="eg-cambios" aria-label={g("ev_actualizado")}>
                  {e.cambios.slice(-3).map((c) => (
                    <li key={`${c.campo}-${c.fecha}`}>
                      {g(`ev_campo_${c.campo}`)}: <del>{c.antes ?? g("ev_porConfirmar")}</del> →{" "}
                      <ins>{c.despues ?? g("ev_porConfirmar")}</ins>{" "}
                      <small className="ep-nota">
                        · {host(c.url)} · {fecha(c.fecha)}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
              <dl className="eg-evento-datos">
                <div>
                  <dt>{g("ev_fecha")}</dt>
                  <dd>
                    {dato(e, "fecha", e.fecha)}
                    {e.fechaFin && (
                      <>
                        {" "}
                        {g("ev_al")} {diaCorto(e.fechaFin)}
                      </>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{g("ev_hora")}</dt>
                  <dd>{dato(e, "hora", e.hora)}</dd>
                </div>
                <div>
                  <dt>{g("ev_lugar")}</dt>
                  <dd>
                    {[e.lugar, e.municipio, e.departamento].filter(Boolean).join(", ") || (
                      <span className="eg-por-confirmar">{g("ev_porConfirmar")}</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{g("ev_precio")}</dt>
                  <dd>{dato(e, "precio", e.precio)}</dd>
                </div>
                {e.boletosUrl && (
                  <div>
                    <dt>{g("ev_boletos")}</dt>
                    <dd>
                      <a href={e.boletosUrl} target="_blank" rel="noreferrer noopener">
                        {host(e.boletosUrl)} <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>{g("ev_fuente")}</dt>
                  <dd>
                    <a href={e.fuenteUrl} target="_blank" rel="noreferrer noopener">
                      {host(e.fuenteUrl)} <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </dd>
                </div>
              </dl>
              <details className="eg-fuentes-evento">
                <summary>
                  {g("ev_fuentes_titulo")} ({e.fuentes.length})
                </summary>
                <ul>
                  {e.fuentes.map((f) => (
                    <li key={f.id}>
                      <a href={f.url} target="_blank" rel="noreferrer noopener">
                        {f.cuenta || f.dominio} <ExternalLink size={12} aria-hidden="true" />
                      </a>{" "}
                      · {g(`ev_tipo_${f.tipo}`)} ({f.puntos})
                      {f.campos.length > 0 && (
                        <small className="ep-nota">
                          {" "}
                          · {g("ev_fuentes_confirmo")}:{" "}
                          {f.campos.map((c) => g(`ev_campo_${c}`)).join(", ")}
                        </small>
                      )}
                      <small className="ep-nota">
                        {" "}
                        · {g("ev_fuentes_leido")} {fecha(f.publicado ?? f.leido)}
                      </small>
                    </li>
                  ))}
                </ul>
              </details>
              <div className="eg-evento-imagen">
                {e.imagenMedioId ? (
                  <>
                    <img
                      src={`/api/granjas/medios/${e.imagenMedioId}`}
                      alt={`${g("ev_imagen")}: ${e.titulo}`}
                      loading="lazy"
                    />
                    <div>
                      <span className={`ep-pill ${e.imagenConfirmada ? "" : "eg-pill-pendiente"}`}>
                        {e.imagenTipo === "ia"
                          ? g("ev_imagenEstadoIA")
                          : g(
                              e.imagenConfirmada
                                ? "ev_imagenEstadoConfirmada"
                                : "ev_imagenEstadoPendiente",
                            )}
                      </span>
                      <small className="ep-nota">
                        {g(`ev_imagenTipo_${e.imagenTipo ?? "afiche"}`)}
                        {e.imagenBaja ? ` · ${g("ev_bajaResolucion")}` : ""}
                      </small>
                      <small className="ep-nota">{e.imagenPermiso}</small>
                      {e.imagenPublicacion && (
                        <small className="ep-nota">
                          {g("ev_or_publicacion")}:{" "}
                          <a
                            href={e.imagenPublicacion.url}
                            target="_blank"
                            rel="noreferrer noopener"
                          >
                            {e.imagenPublicacion.plataforma} · {e.imagenPublicacion.cuenta}
                          </a>{" "}
                          ·{" "}
                          {g(
                            e.imagenPublicacion.verificada
                              ? "ev_or_verificada"
                              : "ev_or_sinVerificar",
                          )}
                          {e.imagenPublicacion.recuperada
                            ? ` · ${g("ev_or_recuperada")} ${fecha(e.imagenPublicacion.recuperada)}`
                            : ""}
                          {e.imagenOrigen ? ` · ${g(`ev_or_origen_${e.imagenOrigen}`)}` : ""}
                        </small>
                      )}
                      <small className="ep-nota">
                        {g(
                          e.imagenTipo === "ia"
                            ? "ev_imagenIAAyuda"
                            : e.imagenConfirmada
                              ? "ev_imagenConfirmadaAyuda"
                              : "ev_imagenPendienteAyuda",
                        )}
                      </small>
                    </div>
                  </>
                ) : (
                  <>
                    <CuadroFecha fecha={e.fecha} locale={locale} />
                    <small className="ep-nota">{g("ev_sinImagen")}</small>
                  </>
                )}
              </div>
              {e.imagenTipo === "ia" && e.imagenes.at(-1)?.ia && (
                <details className="eg-fuentes-evento">
                  <summary>{g("ev_ia_promptUsado")}</summary>
                  <p className="eg-prompt-ia">{e.imagenes.at(-1)!.ia!.prompt}</p>
                  <small className="ep-nota">
                    {g("ev_ia_negativo")}: {e.imagenes.at(-1)!.ia!.negativo} ·{" "}
                    {e.imagenes.at(-1)!.ia!.modelo} · {e.imagenes.at(-1)!.ia!.version}
                  </small>
                </details>
              )}
              {e.imagenes.length > 1 && (
                <details className="eg-fuentes-evento">
                  <summary>
                    {g("ev_historialImagenes")} ({e.imagenes.length})
                  </summary>
                  <ul>
                    {e.imagenes.map((i) => (
                      <li key={i.id}>
                        {g(`ev_imagenTipo_${i.tipo}`)} · {fecha(i.creado)}
                        {i.medioId === e.imagenMedioId ? ` · ${g("ev_imagenActual")}` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="ev-confianza-detalle">
                <IndicadorConfianza g={g} confianza={e.confianza} />
                <details>
                  <summary>{g("ev_conf_desglose")}</summary>
                  <ul>
                    {e.confianza.desglose.map((l, i) => (
                      <li key={i}>
                        <span>{l.concepto}</span>
                        <b>
                          {l.puntos > 0 ? "+" : ""}
                          {l.puntos}
                        </b>
                      </li>
                    ))}
                  </ul>
                  <small>{g("ev_conf_limite")}</small>
                </details>
              </div>
              {e.descripcion && <p className="eg-evento-descripcion">{e.descripcion}</p>}
              {e.spotmiPropuestaId && (
                <p className="ep-nota">
                  {g("ev_propuesta")}: <code>{e.spotmiPropuestaId}</code> ·{" "}
                  {e.spotmiEstado ? g(`ev_spotmi_${e.spotmiEstado}`) : ""}
                  {e.spotmiConsultado ? ` · ${fecha(e.spotmiConsultado)}` : ""}
                </p>
              )}
              {e.estado === "descartado" && e.motivoDescarte && (
                <p className="ep-nota">
                  {g("ev_descartado")} {e.motivoDescarte}
                </p>
              )}
              {e.notaVerificacion && (
                <p className="ep-nota">
                  {g("ev_nota")}: {e.notaVerificacion}
                </p>
              )}
              <div className="ep-acciones eg-evento-acciones">
                {e.estado === "nuevo" && (
                  <button
                    className="ep-boton ep-primario"
                    disabled={ocupado}
                    onClick={() =>
                      void accion(
                        { accion: "aprobar", id: e.id, revision: e.revision },
                        g("ev_estado_aprobado"),
                      )
                    }
                  >
                    <Check size={15} />
                    {g("ev_aprobar")}
                  </button>
                )}
                {e.estado === "aprobado" && !e.spotmiPropuestaId && (
                  <button
                    className="ep-boton ep-primario"
                    disabled={ocupado || !datos.spotmiPublicacion}
                    title={datos.spotmiPublicacion ? undefined : g("ev_publicacionNoHabilitada")}
                    onClick={() => { setAbierto(null); setPublication({ event: e, confirmation: "", aceptarIA: false }); }}
                  >
                    <Send size={15} />
                    {g("ev_publicarSpotmi")}
                  </button>
                )}
                {e.estado === "aprobado" && !e.spotmiPropuestaId && !datos.spotmiPublicacion && !e.spotmiClave?.startsWith("ezra-publicar-") && (
                  <button
                    className="ep-boton"
                    disabled={ocupado || !datos.spotmi}
                    title={datos.spotmi ? undefined : g("ev_spotmiNoConectado")}
                    onClick={() =>
                      void accion({ accion: "enviar_spotmi", id: e.id }, g("ev_enviado"))
                    }
                  >
                    <Send size={15} />
                    {g("ev_enviarSpotmi")}
                  </button>
                )}
                {e.spotmiEstado === "aceptado" && (
                  <button
                    className="ep-boton ep-primario"
                    disabled={ocupado || !datos.spotmiPublicacion}
                    title={datos.spotmiPublicacion ? g("ev_actualizarSpotmiAyuda") : g("ev_publicacionNoHabilitada")}
                    onClick={() => { setAbierto(null); setActualizarWeb({ event: e, confirmation: "", aceptarIA: false }); }}
                  >
                    <Send size={15} />
                    {g("ev_actualizarWeb")}
                  </button>
                )}
                {e.spotmiEstado === "aceptado" && e.spotmiClave?.startsWith("ezra-publicar-") && (
                  <button
                    className="ep-boton"
                    disabled={ocupado || !datos.spotmiPublicacion}
                    title={datos.spotmiPublicacion ? undefined : g("ev_publicacionNoHabilitada")}
                    onClick={() => { setAbierto(null); setPortada({ event: e, confirmation: "", aceptarIA: false }); }}
                  >
                    <Send size={15} />
                    {g("ev_portadaSpotmi")}
                  </button>
                )}
                {e.spotmiPropuestaId && (
                  <button
                    className="ep-boton"
                    disabled={ocupado || !datos.spotmi}
                    onClick={() =>
                      void accion(
                        { accion: "consultar_spotmi", id: e.id },
                        g("ev_estadoActualizado"),
                      )
                    }
                  >
                    <RefreshCw size={15} />
                    {g("ev_consultarSpotmi")}
                  </button>
                )}
                <button
                  className="ep-boton"
                  disabled={ocupado}
                  onClick={() => (
                    setAbierto(null),
                    setEditando({ evento: e, form: aFormulario(e) })
                  )}
                >
                  <Pencil size={15} />
                  {g("ev_editar")}
                </button>
                {e.imagenMedioId && !e.imagenConfirmada && e.imagenTipo !== "ia" && (
                  <button
                    className="ep-boton"
                    disabled={ocupado}
                    onClick={() =>
                      void accion(
                        { accion: "confirmar_imagen", id: e.id, revision: e.revision },
                        g("ev_imagenConfirmadaOk"),
                      )
                    }
                  >
                    <Check size={15} />
                    {g("ev_usarImagenFuente")}
                  </button>
                )}
                {e.imagenTipo !== "afiche" && !e.imagenConfirmada && (
                  <button
                    className="ep-boton"
                    disabled={ocupado}
                    onClick={() =>
                      void accion({ accion: "buscar_imagen", id: e.id }, g("ev_imagenEncontrada"))
                    }
                  >
                    <Search size={15} />
                    {g("ev_buscarImagen")}
                  </button>
                )}
                {!e.imagenConfirmada && (
                  <button
                    className="ep-boton"
                    disabled={ocupado}
                    onClick={() => (setAbierto(null), setOriginal({ evento: e, modo: "buscar" }))}
                  >
                    <Search size={15} />
                    {locale === "es" ? "Buscar imagen original" : "Find original image"}
                  </button>
                )}
                <button
                  className="ep-boton"
                  disabled={ocupado}
                  onClick={() => (
                    setAbierto(null),
                    setImagen({
                      evento: e,
                      url: e.imagenUrl ?? "",
                      permiso: e.imagenConfirmada ? e.imagenPermiso : "",
                    })
                  )}
                >
                  <Imagen size={15} />
                  {g("ev_cambiarImagen")}
                </button>
                {(e.imagenTipo === null || e.imagenTipo === "ia") && (
                  <>
                    <button
                      className="ep-boton"
                      disabled={ocupado || !datos.imagenesIA.activa}
                      title={datos.imagenesIA.activa ? g("ev_ia_ayuda") : datos.imagenesIA.motivo}
                      onClick={() =>
                        void accion(
                          {
                            accion: "generar_referencia",
                            id: e.id,
                            regenerar: e.imagenTipo === "ia",
                          },
                          g("ev_ia_generada"),
                        )
                      }
                    >
                      <Sparkles size={15} />
                      {g(e.imagenTipo === "ia" ? "ev_ia_regenerar" : "ev_ia_generar")}
                    </button>
                    <button
                      className="ep-boton"
                      disabled={ocupado || !datos.imagenesAstra.activa}
                      title={
                        datos.imagenesAstra.activa
                          ? g("ev_ia_astraAyuda")
                          : datos.imagenesAstra.motivo
                      }
                      onClick={() =>
                        void accion(
                          {
                            accion: "generar_referencia",
                            id: e.id,
                            regenerar: e.imagenTipo === "ia",
                            proveedor: "astra",
                          },
                          g("ev_ia_generada"),
                        )
                      }
                    >
                      <Sparkles size={15} />
                      {g("ev_ia_astra")}
                    </button>
                    <button
                      className="ep-boton"
                      disabled={ocupado || !datos.imagenesIA.activa}
                      title={datos.imagenesIA.activa ? undefined : datos.imagenesIA.motivo}
                      onClick={() => void abrirPrompt(e)}
                    >
                      <Pencil size={15} />
                      {g("ev_ia_editarPrompt")}
                    </button>
                    <button
                      className="ep-boton"
                      disabled={ocupado}
                      title={g("ev_ia_copiarAyuda")}
                      onClick={() => void copiarPrompt(e)}
                    >
                      <Copy size={15} />
                      {g("ev_ia_copiarPrompt")}
                    </button>
                    <input
                      ref={archivoIA}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="eg-oculto"
                      tabIndex={-1}
                      aria-hidden="true"
                      onChange={(x) =>
                        x.target.files?.[0] && void subirReferencia(e, x.target.files[0])
                      }
                    />
                    <button
                      className="ep-boton"
                      disabled={ocupado}
                      title={g("ev_ia_subirAyuda")}
                      onClick={() => archivoIA.current?.click()}
                    >
                      <Upload size={15} />
                      {g("ev_ia_subir")}
                    </button>
                  </>
                )}
                <button className="ep-boton" onClick={() => void copiar(e)}>
                  <Copy size={15} />
                  {g("ev_copiarFicha")}
                </button>
                {e.estado !== "descartado" && !e.spotmiPropuestaId && (
                  <button
                    className="ep-boton eg-peligro"
                    disabled={ocupado}
                    onClick={() => (setAbierto(null), setDescartando({ evento: e, motivo: "" }))}
                  >
                    <X size={15} />
                    {g("ev_descartar")}
                  </button>
                )}
              </div>
            </div>
          ))(enPanel)}
      </Modal>
      <Modal open={Boolean(publication)} onClose={() => { if (!ocupado) setPublication(null); }} label={g("ev_publicarSpotmi")} className="ep-modal">
        {publication && (
          <form className="eg-guia" onSubmit={async (event) => {
            event.preventDefault();
            // Segunda confirmación: el primer clic arma el botón, el segundo publica.
            if (publication.confirmation !== "PUBLICAR") return setPublication({ ...publication, confirmation: "PUBLICAR" });
            await accion({ accion: "publicar_spotmi", id: publication.event.id, revision: publication.event.revision, confirmation: publication.confirmation, aceptarIA: publication.aceptarIA }, g("ev_publicadoSpotmi"));
            // Un error también puede reservar una clave e incrementar la revisión.
            setPublication(null);
          }}>
            <h2>{g("ev_publicarSpotmi")}</h2>
            <p>{g("ev_publicacionAviso")}</p>
            <strong>{publication.event.titulo}</strong>
            <p>{publication.event.fecha} {publication.event.hora} · {publication.event.lugar}</p>
            <dl>
              {([
                ["ev_fechaFin", publication.event.fechaFin],
                ["ev_municipio", publication.event.municipio],
                ["ev_departamento", publication.event.departamento],
                ["ev_categoria", publication.event.categoria],
                ["ev_precio", publication.event.precio],
              ] as const).filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{g(label)}</dt><dd>{value}</dd></div>)}
            </dl>
            {publication.event.boletosUrl && <a href={publication.event.boletosUrl} target="_blank" rel="noreferrer">{g("ev_boletos")}</a>}
            <p>{publication.event.descripcion}</p>
            <a href={publication.event.fuenteUrl} target="_blank" rel="noreferrer">{g("ev_fuente")}</a>
            {publication.event.imagenMedioId && publication.event.imagenTipo === "ia"
              ? <AvisoPortadaIA
                  medioId={publication.event.imagenMedioId}
                  titulo={publication.event.titulo}
                  aceptado={publication.aceptarIA}
                  disabled={ocupado}
                  onChange={(aceptarIA) => setPublication({ ...publication, aceptarIA })}
                  g={g}
                />
              : publication.event.imagenMedioId && publication.event.imagenConfirmada
                ? <img src={`/api/granjas/medios/${publication.event.imagenMedioId}`} alt={publication.event.titulo} style={{ maxWidth: "100%", maxHeight: 280, objectFit: "contain" }} />
                : <p>{g("ev_publicacionSinPortada")}</p>}
            {publication.confirmation === "PUBLICAR" && <p className="ev-confirmar-aviso" role="alert">{g("ev_confirmarSegundo")}</p>}
            <span className="ev-acciones">
              <button className={`ep-boton ${publication.confirmation === "PUBLICAR" ? "ev-boton-confirmar" : "ep-primario"}`} type="submit" disabled={ocupado}>
                {publication.confirmation === "PUBLICAR" ? g("ev_confirmarPublicar") : g("ev_publicarSpotmi")}
              </button>
              {publication.confirmation === "PUBLICAR" && <button type="button" className="ep-boton" disabled={ocupado} onClick={() => setPublication({ ...publication, confirmation: "" })}>{g("ev_cancelar")}</button>}
            </span>
          </form>
        )}
      </Modal>
      <Modal open={Boolean(actualizarWeb)} onClose={() => { if (!ocupado) setActualizarWeb(null); }} label={g("ev_actualizarWeb")} className="ep-modal">
        {actualizarWeb && (
          <form className="eg-guia" onSubmit={async (event) => {
            event.preventDefault();
            if (actualizarWeb.confirmation !== "ACTUALIZAR") return setActualizarWeb({ ...actualizarWeb, confirmation: "ACTUALIZAR" });
            if (await accion({ accion: "actualizar_spotmi", id: actualizarWeb.event.id, confirmation: actualizarWeb.confirmation, aceptarIA: actualizarWeb.aceptarIA }, g("ev_actualizadoSpotmi")))
              setActualizarWeb(null);
          }}>
            <h2>{g("ev_actualizarWeb")}</h2>
            <p>{g("ev_actualizarSpotmiAviso")}</p>
            <strong>{actualizarWeb.event.titulo}</strong>
            <p>{actualizarWeb.event.fecha} {actualizarWeb.event.hora} · {actualizarWeb.event.lugar}</p>
            <p>{actualizarWeb.event.descripcion}</p>
            {actualizarWeb.event.estado !== "aprobado" && <p className="ep-error">{g("ev_actualizarAprobar")}</p>}
            {actualizarWeb.event.imagenMedioId && actualizarWeb.event.imagenTipo === "ia"
              ? <AvisoPortadaIA
                  medioId={actualizarWeb.event.imagenMedioId}
                  titulo={actualizarWeb.event.titulo}
                  aceptado={actualizarWeb.aceptarIA}
                  disabled={ocupado}
                  onChange={(aceptarIA) => setActualizarWeb({ ...actualizarWeb, aceptarIA })}
                  g={g}
                />
              : actualizarWeb.event.imagenMedioId && actualizarWeb.event.imagenConfirmada
                ? <img src={`/api/granjas/medios/${actualizarWeb.event.imagenMedioId}`} alt={actualizarWeb.event.titulo} style={{ maxWidth: "100%", maxHeight: 280, objectFit: "contain" }} />
                : <p>{g("ev_actualizarSinImagen")}</p>}
            {actualizarWeb.confirmation === "ACTUALIZAR" && <p className="ev-confirmar-aviso" role="alert">{g("ev_confirmarSegundo")}</p>}
            <span className="ev-acciones">
              <button className={`ep-boton ${actualizarWeb.confirmation === "ACTUALIZAR" ? "ev-boton-confirmar" : "ep-primario"}`} type="submit" disabled={ocupado || actualizarWeb.event.estado !== "aprobado"}>
                {actualizarWeb.confirmation === "ACTUALIZAR" ? g("ev_confirmarActualizar") : g("ev_actualizarWeb")}
              </button>
              {actualizarWeb.confirmation === "ACTUALIZAR" && <button type="button" className="ep-boton" disabled={ocupado} onClick={() => setActualizarWeb({ ...actualizarWeb, confirmation: "" })}>{g("ev_cancelar")}</button>}
            </span>
          </form>
        )}
      </Modal>
      <Modal open={Boolean(portada)} onClose={() => { if (!ocupado) setPortada(null); }} label={g("ev_portadaSpotmi")} className="ep-modal">
        {portada && (
          <form className="eg-guia" onSubmit={async (event) => {
            event.preventDefault();
            if (portada.confirmation !== "PORTADA") return setPortada({ ...portada, confirmation: "PORTADA" });
            await accion({ accion: "portada_spotmi", id: portada.event.id, confirmation: portada.confirmation, aceptarIA: portada.aceptarIA }, g("ev_portadaEnviada"));
            setPortada(null);
          }}>
            <h2>{g("ev_portadaSpotmi")}</h2>
            <p>{g("ev_portadaAviso")}</p>
            <strong>{portada.event.titulo}</strong>
            {portada.event.imagenMedioId && portada.event.imagenTipo === "ia"
              ? <AvisoPortadaIA
                  medioId={portada.event.imagenMedioId}
                  titulo={portada.event.titulo}
                  aceptado={portada.aceptarIA}
                  disabled={ocupado}
                  onChange={(aceptarIA) => setPortada({ ...portada, aceptarIA })}
                  g={g}
                />
              : portada.event.imagenMedioId && portada.event.imagenConfirmada
                ? <><img src={`/api/granjas/medios/${portada.event.imagenMedioId}`} alt={portada.event.titulo} style={{ maxWidth: "100%", maxHeight: 280, objectFit: "contain" }} /><p>{portada.event.imagenPermiso}</p></>
                : <p>{g("ev_portadaSinImagen")}</p>}
            {portada.confirmation === "PORTADA" && <p className="ev-confirmar-aviso" role="alert">{g("ev_confirmarSegundo")}</p>}
            <span className="ev-acciones">
              <button className={`ep-boton ${portada.confirmation === "PORTADA" ? "ev-boton-confirmar" : "ep-primario"}`} type="submit" disabled={ocupado || (portada.event.imagenTipo === "ia" ? !portada.aceptarIA : !portada.event.imagenConfirmada)}>
                {portada.confirmation === "PORTADA" ? g("ev_confirmarPortada") : g("ev_portadaSpotmi")}
              </button>
              {portada.confirmation === "PORTADA" && <button type="button" className="ep-boton" disabled={ocupado} onClick={() => setPortada({ ...portada, confirmation: "" })}>{g("ev_cancelar")}</button>}
            </span>
          </form>
        )}
      </Modal>
      <Modal
        open={Boolean(prompt)}
        onClose={() => setPrompt(null)}
        label={g("ev_ia_editarPrompt")}
        className="ep-modal"
        dismissOnBackdrop
      >
        {prompt && (
          <form
            className="eg-guia"
            onSubmit={async (ev) => {
              ev.preventDefault();
              setOcupado(true);
              setError("");
              try {
                const r = await pedir<{ avisos: string[] }>("/api/granjas/eventos", {
                  accion: "referencia_prompt",
                  id: prompt.evento.id,
                  prompt: prompt.texto,
                });
                if (r.avisos.length && !prompt.forzar) {
                  setPrompt({ ...prompt, avisos: r.avisos });
                  return;
                }
                await pedir("/api/granjas/eventos", {
                  accion: "generar_referencia",
                  id: prompt.evento.id,
                  prompt: prompt.texto,
                  forzar: prompt.forzar,
                  regenerar: prompt.evento.imagenTipo === "ia",
                });
                setAviso(g("ev_ia_generada"));
                setPrompt(null);
              } catch (x) {
                setPrompt({ ...prompt, avisos: [(x as Error).message] });
              } finally {
                setOcupado(false);
                await cargar();
              }
            }}
          >
            <h2>
              {g("ev_ia_editarPrompt")} · {prompt.evento.titulo}
            </h2>
            <p className="ep-nota">{g("ev_ia_promptAyuda")}</p>
            <label className="eg-campo">
              {g("ev_ia_prompt")}
              <textarea
                rows={8}
                maxLength={2000}
                value={prompt.texto}
                onChange={(x) =>
                  setPrompt({ ...prompt, texto: x.target.value, avisos: [], forzar: false })
                }
              />
            </label>
            {prompt.avisos.length > 0 && (
              <div className="ep-alerta" role="alert">
                <ul>
                  {prompt.avisos.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
                <label className="eg-check">
                  <input
                    type="checkbox"
                    checked={prompt.forzar}
                    onChange={(x) => setPrompt({ ...prompt, forzar: x.target.checked })}
                  />
                  {g("ev_ia_forzar")}
                </label>
              </div>
            )}
            <div className="ep-acciones">
              <button
                className="ep-boton ep-primario"
                disabled={ocupado || prompt.texto.trim().length < 20}
              >
                <Sparkles size={15} />
                {g("ev_ia_generar")}
              </button>
              <button type="button" className="ep-boton" onClick={() => setPrompt(null)}>
                {g("ev_cancelar")}
              </button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={Boolean(editando)}
        onClose={() => setEditando(null)}
        label={g("ev_editar")}
        className="ep-modal"
        dismissOnBackdrop
      >
        {editando && (
          <form
            className="eg-guia eg-form-evento"
            onSubmit={async (ev) => {
              ev.preventDefault();
              const f = editando.form;
              const ok = await accion(
                {
                  accion: "editar",
                  id: editando.evento.id,
                  revision: editando.evento.revision,
                  datos: {
                    ...f,
                    fecha: f.fecha || null,
                    fechaFin: f.fechaFin || null,
                    hora: f.hora || null,
                    precio: f.precio.trim() || null,
                    boletosUrl: f.boletosUrl.trim() || null,
                  },
                },
                g("ev_guardado"),
              );
              if (ok) setEditando(null);
            }}
          >
            <h2>{g("ev_editar")}</h2>
            <p className="ep-nota">{g("ev_editarAyuda")}</p>
            {(
              [
                ["titulo", "ev_titulo", "text", 160],
                ["fecha", "ev_fecha", "date", 10],
                ["fechaFin", "ev_fechaFin", "date", 10],
                ["hora", "ev_hora", "time", 5],
                ["lugar", "ev_lugar", "text", 200],
                ["municipio", "ev_municipio", "text", 120],
                ["precio", "ev_precio", "text", 120],
                ["boletosUrl", "ev_boletos", "url", 1000],
                ["fuenteUrl", "ev_fuente", "url", 1000],
              ] as const
            ).map(([campo, etiqueta, tipo, max]) => (
              <label key={campo} className="eg-campo">
                {g(etiqueta)}
                <input
                  type={tipo}
                  maxLength={max}
                  required={campo === "titulo" || campo === "fuenteUrl"}
                  value={editando.form[campo]}
                  placeholder={
                    ["fecha", "hora", "precio"].includes(campo) ? g("ev_porConfirmar") : undefined
                  }
                  onChange={(x) =>
                    setEditando({
                      ...editando,
                      form: { ...editando.form, [campo]: x.target.value },
                    })
                  }
                />
              </label>
            ))}
            <div className="eg-dos">
              <label className="eg-campo">
                {g("ev_departamento")}
                <select
                  value={editando.form.departamento}
                  onChange={(x) =>
                    setEditando({
                      ...editando,
                      form: { ...editando.form, departamento: x.target.value },
                    })
                  }
                >
                  <option value="">—</option>
                  {datos.departamentos.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <label className="eg-campo">
                {g("ev_categoria")}
                <select
                  value={editando.form.categoria}
                  onChange={(x) =>
                    setEditando({
                      ...editando,
                      form: { ...editando.form, categoria: x.target.value },
                    })
                  }
                >
                  {datos.categorias.map((c) => (
                    <option key={c} value={c}>
                      {g(`ev_cat_${c}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="eg-campo">
              {g("ev_descripcion")}
              <textarea
                rows={4}
                maxLength={300}
                value={editando.form.descripcion}
                onChange={(x) =>
                  setEditando({
                    ...editando,
                    form: { ...editando.form, descripcion: x.target.value },
                  })
                }
              />
              <small>{editando.form.descripcion.length}/300</small>
            </label>
            <div className="ep-acciones">
              <button className="ep-boton ep-primario" disabled={ocupado}>
                {g("guardar")}
              </button>
              <button type="button" className="ep-boton" onClick={() => setEditando(null)}>
                {g("ev_cancelar")}
              </button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={Boolean(descartando)}
        onClose={() => setDescartando(null)}
        label={g("ev_descartar")}
        className="ep-modal"
        dismissOnBackdrop
      >
        {descartando && (
          <form
            className="eg-guia"
            onSubmit={async (ev) => {
              ev.preventDefault();
              const ok = await accion(
                {
                  accion: "descartar",
                  id: descartando.evento.id,
                  revision: descartando.evento.revision,
                  motivo: descartando.motivo,
                },
                g("ev_estado_descartado"),
              );
              if (ok) setDescartando(null);
            }}
          >
            <h2>
              {g("ev_descartar")} · {descartando.evento.titulo}
            </h2>
            <label className="eg-campo">
              {g("ev_motivo")}
              <textarea
                rows={3}
                required
                minLength={3}
                maxLength={300}
                value={descartando.motivo}
                onChange={(x) => setDescartando({ ...descartando, motivo: x.target.value })}
              />
            </label>
            <p className="ep-nota">{g("ev_motivoAyuda")}</p>
            <div className="ep-acciones">
              <button
                className="ep-boton eg-peligro"
                disabled={ocupado || descartando.motivo.trim().length < 3}
              >
                {g("ev_descartar")}
              </button>
              <button type="button" className="ep-boton" onClick={() => setDescartando(null)}>
                {g("ev_cancelar")}
              </button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={Boolean(imagen)}
        onClose={() => setImagen(null)}
        label={g("ev_imagen")}
        className="ep-modal"
        dismissOnBackdrop
      >
        {imagen && (
          <form
            className="eg-guia"
            onSubmit={async (ev) => {
              ev.preventDefault();
              const ok = await accion(
                {
                  accion: "imagen",
                  id: imagen.evento.id,
                  revision: imagen.evento.revision,
                  url: imagen.url,
                  permiso: imagen.permiso,
                },
                g("ev_imagenAutorizada"),
              );
              if (ok) setImagen(null);
            }}
          >
            <h2>{g("ev_autorizarImagen")}</h2>
            <label className="eg-campo">
              {g("ev_imagenUrl")}
              <input
                type="url"
                required
                maxLength={1000}
                value={imagen.url}
                onChange={(x) => setImagen({ ...imagen, url: x.target.value })}
              />
            </label>
            <label className="eg-campo">
              {g("ev_permiso")}
              <input
                required
                minLength={3}
                maxLength={500}
                value={imagen.permiso}
                onChange={(x) => setImagen({ ...imagen, permiso: x.target.value })}
              />
            </label>
            <p className="ep-nota">{g("ev_permisoAyuda")}</p>
            <div className="ep-acciones">
              <button
                className="ep-boton ep-primario"
                disabled={
                  ocupado || imagen.permiso.trim().length < 3 || !imagen.url.startsWith("https://")
                }
              >
                {g("ev_autorizarImagen")}
              </button>
              {imagen.evento.imagenMedioId && (
                <button
                  type="button"
                  className="ep-boton eg-peligro"
                  disabled={ocupado}
                  onClick={async () => {
                    const ok = await accion(
                      {
                        accion: "imagen",
                        id: imagen.evento.id,
                        revision: imagen.evento.revision,
                        medioId: null,
                        permiso: "",
                      },
                      g("ev_quitarImagen"),
                    );
                    if (ok) setImagen(null);
                  }}
                >
                  {g("ev_quitarImagen")}
                </button>
              )}
              <button type="button" className="ep-boton" onClick={() => setImagen(null)}>
                {g("ev_cancelar")}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/** Círculo de confianza (verde ≥ 80, amarillo 50–79, rojo < 50); el desglose aparece al pasar el cursor o con el teclado. */
/** Sin imagen: el mismo cuadro azul marino de Spotmi con el día grande y el mes. */
function CuadroFecha({
  fecha,
  locale,
  grande = false,
}: {
  fecha: string | null;
  locale: string;
  grande?: boolean;
}) {
  const d = fecha ? new Date(`${fecha}T12:00:00Z`) : null;
  return (
    <div className={`eg-cuadro-fecha ${grande ? "eg-cuadro-grande" : ""}`} aria-hidden="true">
      <strong>{d ? d.getUTCDate() : "?"}</strong>
      <span>
        {d
          ? new Intl.DateTimeFormat(locale === "es" ? "es-SV" : "en-US", {
              month: "short",
              timeZone: "UTC",
            })
              .format(d)
              .replace(".", "")
          : "—"}
      </span>
    </div>
  );
}

/** Calendario: eventos aprobados o enviados a Spotmi con fecha confirmada, por día. */
export function AgendaEventos({ g, locale }: { g: (clave: string) => string; locale: string }) {
  const [eventos, setEventos] = useState<EventSummary[] | null>(null);
  useEffect(() => {
    let vivo = true;
    pedir<Respuesta>(`/api/granjas/eventos?vista=resumen&desde=${hoyLocal()}`)
      .then((r) => vivo && setEventos(r.eventos.filter((e) => e.fecha && e.estado === "aprobado")))
      .catch(() => vivo && setEventos([]));
    return () => {
      vivo = false;
    };
  }, []);
  if (!eventos) return <p role="status">{g("cargando")}</p>;
  const dias = [...new Set(eventos.map((e) => e.fecha!))];
  return (
    <section className="eg-bloque">
      <h2 className="eg-subtitulo">{g("cal_eventos")}</h2>
      <p className="ep-nota">{g("cal_eventosAyuda")}</p>
      {!dias.length ? (
        <p className="ep-nota">{g("cal_sinEventos")}</p>
      ) : (
        <ol className="eg-agenda-eventos">
          {dias.map((dia) => (
            <li key={dia}>
              <time dateTime={dia}>
                {new Intl.DateTimeFormat(locale === "es" ? "es-SV" : "en-US", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  timeZone: "UTC",
                }).format(new Date(`${dia}T12:00:00Z`))}
              </time>
              <ul>
                {eventos
                  .filter((e) => e.fecha === dia)
                  .map((e) => (
                    <li key={e.id}>
                      <strong>{e.titulo}</strong>
                      <span>
                        {[e.hora, e.lugar || e.municipio].filter(Boolean).join(" · ")} ·{" "}
                        {g(`ev_estado_${e.estadoVisible}`)}
                      </span>
                    </li>
                  ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Aviso obligatorio antes de usar una imagen generada con IA como portada pública en Spotmi. */
function AvisoPortadaIA({ medioId, titulo, aceptado, disabled, onChange, g }: {
  medioId: string;
  titulo: string;
  aceptado: boolean;
  disabled: boolean;
  onChange: (aceptado: boolean) => void;
  g: (clave: string) => string;
}) {
  return (
    <div className="ev-aviso-ia" role="alert">
      <img src={`/api/granjas/medios/${medioId}`} alt={titulo} />
      <strong>{g("ev_iaPortadaTitulo")}</strong>
      <p>{g("ev_iaPortadaAviso")}</p>
      <label className="eg-check">
        <input type="checkbox" checked={aceptado} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        {g("ev_iaPortadaAcepto")}
      </label>
      {!aceptado && <p className="ev-ia-nota">{g("ev_iaPortadaSinAceptar")}</p>}
    </div>
  );
}
