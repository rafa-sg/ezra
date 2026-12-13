"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  Clock,
  Flame,
  Plus,
  Pencil,
  Radio,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Upload,
  Video,
} from "lucide-react";
import { TrendDiscovery } from "./trend-discovery";
import type { NichoRadar, VideoRadar } from "@/lib/radar/modelo";
import type { EstadoConector } from "@/lib/radar/multired";
import { pedir } from "../granjas/cliente";
import "./radar.css";
import "./radar-utilidades.css";

type Tr = (c: string) => string;

export function RadarViral({
  tr,
  onIrALaboratorio,
  canOpenConnections,
}: {
  tr: Tr;
  canOpenConnections: boolean;
  onIrALaboratorio?: (nichoId?: string, videoId?: string) => void;
}) {
  const [nichos, setNichos] = useState<NichoRadar[]>([]);
  const [nichoActivo, setNichoActivo] = useState<string | null>(null);
  const [videos, setVideos] = useState<VideoRadar[]>([]);
  const [conectores, setConectores] = useState<Record<string, EstadoConector>>({});
  const [cargando, setCargando] = useState(true);
  const [rastreando, setRastreando] = useState(false);
  const [mostrarImportar, setMostrarImportar] = useState(false);
  const [mostrarNuevoNicho, setMostrarNuevoNicho] = useState(false);
  const [textoImportar, setTextoImportar] = useState("");
  const [nuevoNichoRegion, setNuevoNichoRegion] = useState("SV");
  const [nuevoNichoNombre, setNuevoNichoNombre] = useState("");
  const [nuevoNichoKeywords, setNuevoNichoKeywords] = useState("");
  const [editandoNichoId, setEditandoNichoId] = useState<string | null>(null);
  const [sugiriendo, setSugiriendo] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    try {
      setCargando(true);
      const resNichos = await pedir<{ nichos: NichoRadar[] }>("/api/radar/nichos");
      setNichos(resNichos.nichos || []);

      const actualNicho = nichoActivo ?? resNichos.nichos?.[0]?.id ?? null;
      if (!nichoActivo && actualNicho) {
        setNichoActivo(actualNicho);
      }

      const resVideos = await pedir<{ videos: VideoRadar[]; conectores: Record<string, EstadoConector> }>(
        actualNicho ? `/api/radar/videos?nichoId=${actualNicho}` : "/api/radar/videos",
      );

      setVideos(resVideos.videos || []);
      setConectores(resVideos.conectores || {});
      return resVideos.conectores.youtube;
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error cargando datos del radar.");
    } finally {
      setCargando(false);
    }
  }, [nichoActivo]);

  useEffect(() => {
    queueMicrotask(() => void cargarDatos());
  }, [cargarDatos]);

  const reconnectYoutube = Boolean(conectores.youtube?.requiereReconexion);
  useEffect(() => {
    if (!reconnectYoutube) return;
    const refresh = async () => {
      const youtube = await cargarDatos();
      if (youtube?.conectado) setMensaje(tr("ez_radar_canal_listo"));
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [reconnectYoutube, cargarDatos, tr]);

  const ejecutarRastreo = async () => {
    try {
      setRastreando(true);
      setMensaje(null);
      const res = await pedir<{
        recolectados: number;
        conectores: Record<string, EstadoConector>;
        nichos?: number;
        videos: VideoRadar[];
        errores?: { origen: string; mensaje: string }[];
      }>(
        "/api/radar/videos",
        {
          accion: "recolectar",
          nichoId: nichoActivo || undefined,
        },
      );
      setVideos(res.videos || []);
      setConectores(res.conectores);
      const fallas = res.errores ?? [];
      if (res.nichos === 0) {
        setMensaje("No hay nichos activos que rastrear. Crea uno con «Nuevo nicho» (por ejemplo, «novelas coreanas» con sus palabras clave) y vuelve a rastrear.");
        return;
      }
      const count = String(res.recolectados);
      const summary = fallas.length
        ? tr(res.recolectados ? "ez_radar_parcial" : "ez_radar_incompleto")
        : tr("ez_radar_completado");
      setMensaje([summary.replace("{n}", count), ...fallas.map(f => f.origen + " · " + f.mensaje)].join(" "));

    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error al rastrear videos.");
    } finally {
      setRastreando(false);
    }
  };

  const cerrarFormNicho = () => {
    setMostrarNuevoNicho(false);
    setEditandoNichoId(null);
    setNuevoNichoNombre("");
    setNuevoNichoKeywords("");
    setNuevoNichoRegion("SV");
  };

  const abrirEdicionNicho = (n: NichoRadar) => {
    setNuevoNichoRegion(n.region);
    setEditandoNichoId(n.id);
    setNuevoNichoNombre(n.nombre);
    setNuevoNichoKeywords(n.palabrasClave.join(", "));
    setMostrarNuevoNicho(true);
  };

  // Con solo el nombre, la IA local propone palabras clave de búsqueda (editables antes de guardar).
  const sugerirKeywords = async (nombre = nuevoNichoNombre) => {
    if (nombre.trim().length < 2 || sugiriendo) return;
    try {
      setSugiriendo(true);
      setMensaje(null);
      const res = await pedir<{ palabrasClave: string[] }>("/api/radar/nichos/sugerir", { nombre: nombre.trim() });
      setNuevoNichoKeywords(res.palabrasClave.join(", "));
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : "No se pudieron sugerir palabras clave.");
    } finally {
      setSugiriendo(false);
    }
  };

  const handleCrearNicho = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoNichoNombre.trim()) return;
    try {
      const keywords = nuevoNichoKeywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);
      if (editandoNichoId) {
        const respuesta = await fetch("/api/radar/nichos", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editandoNichoId, nombre: nuevoNichoNombre.trim(), palabrasClave: keywords }),
        });
        const datos = (await respuesta.json().catch(() => ({}))) as { nicho?: NichoRadar; error?: string };
        if (!respuesta.ok || !datos.nicho) throw new Error(datos.error || `Error ${respuesta.status}`);
        const nicho = datos.nicho;
        setNichos((prev) => prev.map((n) => (n.id === nicho.id ? nicho : n)));
        setMensaje(`Nicho «${nicho.nombre}» actualizado. Rastrea ahora para ver los resultados.`);
        cerrarFormNicho();
        return;
      }
      const res = await pedir<{ nicho: NichoRadar }>("/api/radar/nichos", {
        nombre: nuevoNichoNombre.trim(),
        palabrasClave: keywords,
        region: nuevoNichoRegion,
      });
      setNichos((prev) => [...prev, res.nicho]);
      setNichoActivo(res.nicho.id);
      cerrarFormNicho();
      setMensaje(`Nicho «${res.nicho.nombre}» creado.`);
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : "Error al guardar el nicho.");
    }
  };

  const handleImportar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textoImportar.trim()) return;
    try {
      const res = await pedir<{ importados: number; videos: VideoRadar[] }>(
        "/api/radar/perfiles/importar",
        {
          nichoId: nichoActivo,
          texto: textoImportar,
        },
      );
      setTextoImportar("");
      setMostrarImportar(false);
      setMensaje(`${res.importados} enlaces/videos importados exitosamente.`);
      cargarDatos();
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : "Error al importar enlaces.");
    }
  };

  const formatearCifra = (n: number) => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
    return n.toString();
  };

  return (
    <div className="ez-radar-layout">
      <TrendDiscovery onChoose={(card, region) => {
        setEditandoNichoId(null); setNuevoNichoRegion(region);
        setNuevoNichoNombre(card.title.slice(0, 100)); setNuevoNichoKeywords(card.keywords.join(", "));
        setMostrarNuevoNicho(true); setMensaje("Referencia elegida. Ajusta el nombre al artista, película, serie o tema que quieres seguir y guarda el nicho. No se ha creado todavía.");
        window.requestAnimationFrame(() => document.getElementById("radar-niche-editor")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" }));
      }} />
      {/* Banner de estado de automatización y hora local */}
      <div className="ez-radar-banner">
        <div className="ez-radar-banner-info">
          <Clock size={22} className="text-amber-400" />
          <div>
            <h3>{tr("ez_radar_automatizacion_titulo")}</h3>
            <p>{tr("ez_radar_automatizacion_desc")}</p>
          </div>
        </div>
        <div className="ez-radar-banner-actions">
          <button
            type="button"
            className="ep-boton ep-secundario"
            onClick={() => setMostrarImportar((v) => !v)}
          >
            <Upload size={15} />
            {tr("ez_radar_importar_rapido")}
          </button>
          <button
            type="button"
            className="ep-boton ep-primario"
            disabled={rastreando || cargando}
            onClick={ejecutarRastreo}
          >
            <RefreshCw size={15} className={rastreando ? "animate-spin" : ""} />
            {rastreando ? tr("ez_radar_rastreando") : tr("ez_radar_rastrear_ahora")}
          </button>
        </div>
      </div>

      {mensaje && (
        <div role="status" className="p-3 rounded-lg bg-blue-900/30 border border-blue-500/30 text-blue-200 text-sm">
          {mensaje}
        </div>
      )}

      {/* Selector de nichos */}
      <div className="ez-radar-nichos">
        <button
          type="button"
          className={`ez-radar-chip ${nichoActivo === null ? "activo" : ""}`}
          onClick={() => setNichoActivo(null)}
        >
          <Radio size={14} />
          {tr("ez_radar_todos_los_nichos")}
        </button>
        {nichos.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`ez-radar-chip ${nichoActivo === n.id ? "activo" : ""}`}
            onClick={() => setNichoActivo(n.id)}
          >
            {n.nombre}
          </button>
        ))}
        <button
          type="button"
          className="ez-radar-chip"
          onClick={() => (mostrarNuevoNicho ? cerrarFormNicho() : setMostrarNuevoNicho(true))}
        >
          <Plus size={14} />
          {tr("ez_radar_nuevo_nicho")}
        </button>
      </div>

      {/* Formulario nuevo nicho */}
      {(() => {
        const n = nichos.find((x) => x.id === nichoActivo);
        if (!n || mostrarNuevoNicho) return null;
        return (
          <div className="ez-radar-keywords-linea">
            <span className="text-xs text-zinc-500">{tr("ez_radar_palabras_clave")}:</span>
            <span className="text-xs">{n.palabrasClave.length ? n.palabrasClave.join(" · ") : n.nombre}</span>
            <button type="button" className="ez-radar-chip" onClick={() => abrirEdicionNicho(n)}>
              <Pencil size={12} />
              {tr("ez_radar_editar_nicho")}
            </button>
          </div>
        );
      })()}

      {mostrarNuevoNicho && (
        <form id="radar-niche-editor" onSubmit={handleCrearNicho} className="ez-radar-import-box">
          <p className="text-xs text-zinc-500">Región del nicho: {nuevoNichoRegion}</p>
          <h4 className="font-semibold text-sm">
            {tr(editandoNichoId ? "ez_radar_editar_nicho_titulo" : "ez_radar_crear_nicho_titulo")}
          </h4>
          <input
            type="text"
            className="ez-radar-textarea"
            style={{ minHeight: "40px" }}
            placeholder={tr("ez_radar_nicho_placeholder")}
            value={nuevoNichoNombre}
            onChange={(e) => setNuevoNichoNombre(e.target.value)}
            onBlur={(e) => {
              if (!editandoNichoId && !nuevoNichoKeywords.trim()) void sugerirKeywords(e.target.value);
            }}
          />
          <div className="flex gap-2 items-center">
            <input
              type="text"
              className="ez-radar-textarea flex-1"
              style={{ minHeight: "40px" }}
              placeholder={sugiriendo ? tr("ez_radar_sugiriendo") : tr("ez_radar_keywords_placeholder")}
              value={nuevoNichoKeywords}
              onChange={(e) => setNuevoNichoKeywords(e.target.value)}
              disabled={sugiriendo}
            />
            <button
              type="button"
              className="ep-boton ep-secundario"
              onClick={() => void sugerirKeywords()}
              disabled={sugiriendo || nuevoNichoNombre.trim().length < 2}
            >
              <Sparkles size={14} className={sugiriendo ? "animate-spin" : ""} />
              {sugiriendo ? tr("ez_radar_sugiriendo") : tr("ez_radar_sugerir_ia")}
            </button>
          </div>
          <p className="text-xs text-zinc-500">{tr("ez_radar_sugerir_ayuda")}</p>
          <div className="flex gap-2">
            <button type="submit" className="ep-boton ep-primario" disabled={sugiriendo}>
              {tr("ez_guardar")}
            </button>
            <button type="button" className="ep-boton ep-secundario" onClick={cerrarFormNicho}>
              {tr("p_cancelar")}
            </button>
          </div>
        </form>
      )}

      {/* Formulario de importación manual */}
      {mostrarImportar && (
        <form onSubmit={handleImportar} className="ez-radar-import-box">
          <h4 className="font-semibold text-sm">{tr("ez_radar_importar_box_titulo")}</h4>
          <p className="text-xs text-zinc-400">{tr("ez_radar_importar_box_desc")}</p>
          <textarea
            className="ez-radar-textarea"
            placeholder="https://www.youtube.com/watch?v=...\nhttps://www.tiktok.com/@user/video/..."
            value={textoImportar}
            onChange={(e) => setTextoImportar(e.target.value)}
          />
          <div className="flex gap-2">
            <button type="submit" className="ep-boton ep-primario">
              {tr("ez_radar_importar_btn")}
            </button>
            <button
              type="button"
              className="ep-boton ep-secundario"
              onClick={() => setMostrarImportar(false)}
            >
              {tr("p_cancelar")}
            </button>
          </div>
        </form>
      )}

      {/* Estado conectores de redes */}
      <div className="ez-radar-conectores">
        {Object.entries(conectores).map(([red, c]) => (
          <div
            key={red}
            className={`ez-radar-conector-pill ${c.conectado ? "conectado" : "desconectado"}`}
            title={c.motivo}
          >
            <span
              className={`w-2 h-2 rounded-full ${c.conectado ? "bg-green-500" : "bg-zinc-600"}`}
            />
            <span className="capitalize font-medium">{red}</span>
            <span className="text-zinc-500 text-xs">({c.requiereReconexion ? tr("ez_radar_permiso") : c.tipo})</span>
          </div>
        ))}
      </div>

      {reconnectYoutube && (
        <p>{canOpenConnections
          ? <a className="ep-boton ep-secundario" href="?seccion=conexiones#cuenta-youtube" target="_blank" rel="noopener noreferrer">{tr("ez_virales_conexion")}</a>
          : tr("ez_radar_pedir_conexion")}</p>
      )}

      {/* Grid de videos del radar */}
      <div className="ez-radar-seccion">
        <div className="ez-radar-seccion-header">
          <h4>{tr("ez_radar_videos_detectados")} ({videos.length})</h4>
          {onIrALaboratorio && (
            <button
              type="button"
              className="ep-boton ep-secundario text-xs"
              onClick={() => onIrALaboratorio(nichoActivo ?? undefined)}
            >
              <TrendingUp size={14} />
              {tr("ez_radar_ir_laboratorio")}
            </button>
          )}
        </div>

        {videos.length === 0 ? (
          <div className="p-8 text-center text-zinc-400 text-sm">
            {tr(reconnectYoutube ? "ez_radar_sin_videos_permiso" : "ez_radar_sin_videos")}
          </div>
        ) : (
          <div className="ez-radar-videos-grid">
            {videos.map((v) => (
              <div key={v.id} className="ez-radar-video-card">
                <div className="ez-radar-video-thumb">
                  {v.miniatura ? (
                    <img src={v.miniatura} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <Video size={30} className="text-zinc-600" />
                  )}
                  <span className={`ez-radar-badge-clasif ez-badge-${v.clasificacion}`}>
                    {v.clasificacion === "emergente" ? (
                      <span className="flex items-center gap-1">
                        <TrendingUp size={10} /> {tr("ez_radar_emergente")}
                      </span>
                    ) : v.clasificacion === "viral" ? (
                      <span className="flex items-center gap-1">
                        <Flame size={10} /> {tr("ez_radar_viral_tag")}
                      </span>
                    ) : (
                      tr("ez_radar_normal")
                    )}
                  </span>
                </div>

                <div className="ez-radar-video-body">
                  <a
                    href={v.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="ez-radar-video-title"
                  >
                    {v.titulo || v.url}
                  </a>
                  <div className="ez-radar-video-meta">
                    <span>{v.autor || v.plataforma}</span>
                    <a
                      href={v.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-blue-400 hover:underline flex items-center gap-0.5"
                    >
                      <ArrowUpRight size={12} />
                    </a>
                  </div>

                  <div className="ez-radar-metricas-row">
                    <div className="ez-radar-metrica-item">
                      <span>{tr("ez_radar_vistas_h")}</span>
                      <strong>{formatearCifra(v.vistasHora)}/h</strong>
                    </div>
                    <div className="ez-radar-metrica-item">
                      <span>{tr("ez_radar_vistas_dia")}</span>
                      <strong>{formatearCifra(v.vistasDia)}/d</strong>
                    </div>
                    <div className="ez-radar-metrica-item">
                      <span>{tr("ez_radar_despegue")}</span>
                      <strong className={v.ratioDespegue > 0 ? "text-amber-400" : "text-zinc-500"} title={v.ratioDespegue > 0 ? "Vistas de este video ÷ promedio de vistas por video del canal" : "Sin promedio del canal para comparar"}>
                        {v.ratioDespegue > 0 ? `${v.ratioDespegue.toFixed(1)}×` : "—"}
                      </strong>
                    </div>
                  </div>
                  {onIrALaboratorio && (
                    <button
                      type="button"
                      className="ep-boton ep-secundario ez-radar-version-propia"
                      onClick={() => onIrALaboratorio(v.nichoId ?? nichoActivo ?? undefined, v.id)}
                      title={tr("ez_radar_version_propia_ayuda")}
                    >
                      <Sparkles size={14} />
                      {tr("ez_radar_version_propia")}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
