"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Clapperboard,
  Film,
  FlaskConical,
  ImagePlus,
  Send,
  Plus,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import type {
  GuionVertical,
  NichoRadar,
  PromptExperimento,
  PromptFamilia,
  PromptVersion,
  PropuestaMejora,
  VideoRadar,
} from "@/lib/radar/modelo";
import { pedir } from "../granjas/cliente";
import { proveedores } from "@/lib/produccion/modelo";
import { StoryEditor } from "./story-editor";
import { VideoProjects } from "./video-projects";
import type { VideoProject } from "@/lib/radar/project-model";
import { CharacterReferences } from "./character-references";
import { characterReferenceSchema, type CharacterReference } from "@/lib/radar/personaje-modelo";
import "./laboratorio.css";
import "./radar-utilidades.css";

type Tr = (c: string) => string;

/** Prompt de partida cuando el nicho todavía no tiene una familia de prompts guardada. */
const PROMPT_BASE =
  "Escribe un guion corto de alta retención para video vertical (TikTok, Shorts, Reels): gancho potente en los primeros 3 segundos, un conflicto claro, un giro antes del final y cierre que invite a seguir la historia.";

export function LaboratorioPrompts({
  tr,
  nichoInicialId,
  videoReferenciaId,
  onQuitarReferencia,
  onAbrirGranja,
}: {
  tr: Tr;
  nichoInicialId?: string;
  /** Video del Radar que sirve de molde para crear una versión propia. */
  videoReferenciaId?: string;
  onQuitarReferencia?: () => void;
  /** Abre la granja «Versiones propias» después de mandar un video a revisión. */
  onAbrirGranja?: (granjaId: string) => void;
}) {
  const [nichos, setNichos] = useState<NichoRadar[]>([]);
  const [nichoSeleccionado, setNichoSeleccionado] = useState<string | null>(
    nichoInicialId ?? null,
  );
  const [familias, setFamilias] = useState<
    (PromptFamilia & { versiones: PromptVersion[]; ultimaVersion: PromptVersion | null })[]
  >([]);
  const [familiaActiva, setFamiliaActiva] = useState<string | null>(null);
  const [versionActiva, setVersionActiva] = useState<PromptVersion | null>(null);
  const [experimentos, setExperimentos] = useState<PromptExperimento[]>([]);
  const [analizando, setAnalizando] = useState(false);
  const [generandoGuion, setGenerandoGuion] = useState(false);
  const [propuesta, setPropuesta] = useState<PropuestaMejora | null>(null);
  const [characterReference, setCharacterReference] = useState<CharacterReference>(() => characterReferenceSchema.parse({}));
  const [referencesReady, setReferencesReady] = useState(false);
  const [provider, setProvider] = useState<VideoProject["provider"]>("claude");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectReference, setProjectReference] = useState<CharacterReference | undefined>();
  const [projectLoad, setProjectLoad] = useState(0);
  const [guion, setGuion] = useState<GuionVertical | null>(null);
  const [nuevoPromptTexto, setNuevoPromptTexto] = useState("");
  const [temaGuion, setTemaGuion] = useState("Historias y curiosidades virales");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [referencia, setReferencia] = useState<VideoRadar | null>(null);
  const [renderizando, setRenderizando] = useState(false);
  const [videoRender, setVideoRender] = useState<{ id: string; nombre: string } | null>(null);
  // Imagen o video de cada escena (por índice) y qué escena se está generando.
  const [mediosEscena, setMediosEscena] = useState<Record<number, { id: string; mime: string }>>({});
  const [generandoEscena, setGenerandoEscena] = useState<number | null>(null);
  const [textoPublicacion, setTextoPublicacion] = useState("");
  const [canalesPublicacion, setCanalesPublicacion] = useState<string[]>(["tiktok", "instagram", "youtube"]);
  const [enviando, setEnviando] = useState(false);

  const [projectVideo, setProjectVideo] = useState<string | null | undefined>(undefined);
  const activeReferenceId = projectVideo === undefined ? videoReferenciaId : projectVideo;
  useEffect(() => {
    let cancelled = false;
    if (!activeReferenceId) return;
    queueMicrotask(async () => {
      try {
        const res = await pedir<{ video: VideoRadar }>(`/api/radar/videos?id=${activeReferenceId}`);
        if (!cancelled) setReferencia(res.video);
      } catch (e) {
        if (!cancelled) setMensaje(e instanceof Error ? e.message : "No se pudo leer el video de referencia.");
      }
    });
    return () => { cancelled = true; };
  }, [activeReferenceId]);

  // Formulario nueva familia
  const [mostrarNuevaFamilia, setMostrarNuevaFamilia] = useState(false);
  const [nuevaFamNombre, setNuevaFamNombre] = useState("");
  const [nuevaFamTipo, setNuevaFamTipo] = useState<"guion" | "escenas_imagen" | "gancho_copy" | "video">("guion");

  const cargarDatos = useCallback(async () => {
    try {
      const resNichos = await pedir<{ nichos: NichoRadar[] }>("/api/radar/nichos");
      setNichos(resNichos.nichos || []);

      const nichoId = nichoSeleccionado ?? resNichos.nichos?.[0]?.id ?? null;
      if (!nichoSeleccionado && nichoId) {
        setNichoSeleccionado(nichoId);
      }

      const resFamilias = await pedir<{
        familias: (PromptFamilia & { versiones: PromptVersion[]; ultimaVersion: PromptVersion | null })[];
      }>(nichoId ? `/api/radar/laboratorio?nichoId=${nichoId}` : "/api/radar/laboratorio");

      setFamilias(resFamilias.familias || []);

      const famActual =
        resFamilias.familias.find((f) => f.id === familiaActiva) ??
        resFamilias.familias[0] ??
        null;

      if (!famActual) {
        // Al cambiar a un nicho sin familias no debe quedar la versión del nicho anterior.
        setFamiliaActiva(null);
        setVersionActiva(null);
        setExperimentos([]);
        setPropuesta(null);
      }
      if (famActual) {
        setFamiliaActiva(famActual.id);
        const vActual = famActual.ultimaVersion ?? famActual.versiones?.[0] ?? null;
        setVersionActiva(vActual);
        if (vActual) {
          setNuevoPromptTexto(vActual.textoPrompt);
          const resExp = await pedir<{ experimentos: PromptExperimento[] }>(
            `/api/radar/laboratorio/experimentos?versionId=${vActual.id}`,
          );
          setExperimentos(resExp.experimentos || []);
        }
      }
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error cargando laboratorio.");
    }
  }, [nichoSeleccionado, familiaActiva]);

  useEffect(() => {
    queueMicrotask(() => void cargarDatos());
  }, [cargarDatos]);

  const seleccionarVersion = async (v: PromptVersion) => {
    setVersionActiva(v);
    setNuevoPromptTexto(v.textoPrompt);
    setPropuesta(null);
    try {
      const resExp = await pedir<{ experimentos: PromptExperimento[] }>(
        `/api/radar/laboratorio/experimentos?versionId=${v.id}`,
      );
      setExperimentos(resExp.experimentos || []);
    } catch {
      setExperimentos([]);
    }
  };

  const proponerMejora = async () => {
    if (!nichoSeleccionado || !versionActiva) {
      setMensaje("Elige un nicho y una versión de prompt primero.");
      return;
    }
    try {
      setAnalizando(true);
      setMensaje(null);
      const res = await pedir<{ propuesta: PropuestaMejora }>("/api/radar/analisis", {
        nichoId: nichoSeleccionado,
        versionId: versionActiva.id,
        proveedor: "claude",
      });
      setPropuesta(res.propuesta);
      setMensaje("¡Análisis completado! Revisa la propuesta y los patrones ganadores abajo.");
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error proponiendo mejora.");
    } finally {
      setAnalizando(false);
    }
  };

  const adoptarPropuesta = async () => {
    if (!propuesta || !familiaActiva) return;
    try {
      const res = await pedir<{ version: PromptVersion }>("/api/radar/laboratorio", {
        accion: "crear_version",
        familiaId: familiaActiva,
        textoPrompt: propuesta.propuestaVersion.textoPrompt,
        cambios: propuesta.propuestaVersion.cambios,
        hipotesis: propuesta.propuestaVersion.hipotesis,
        modeloOrigen: "claude",
        patronesDetectados: propuesta.patronesGanadores,
      });
      setPropuesta(null);
      setMensaje(`Nueva versión v${res.version.version} guardada.`);
      cargarDatos();
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error al guardar versión.");
    }
  };

  const generarGuion = async () => {
    try {
      setGenerandoGuion(true);
      setMensaje(null);
      const nicho = nichos.find((n) => n.id === nichoSeleccionado);
      const res = await pedir<{ guion: GuionVertical }>("/api/radar/guion", {
        promptTexto: nuevoPromptTexto.trim() || PROMPT_BASE,
        tema: temaGuion.trim() || nicho?.nombre || "Video viral",
        duracionDeseadaSegundos: 30,
        proveedor: provider,
        ...(referencia ? { referenciaVideoId: referencia.id } : {}),
      });
      setGuion(res.guion);
      setVideoRender(null);
      setMediosEscena({});
      setTextoPublicacion(`${res.guion.titulo}\n\n${res.guion.llamadaAccion}`.trim());
      setMensaje(`Guion vertical generado con éxito: ${res.guion.escenas.length} escenas.`);
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error generando guion.");
    } finally {
      setGenerandoGuion(false);
    }
  };

  // Render local (FFmpeg, $0): video vertical 1080×1920 con el gancho y los textos del guion.
  function openProject(project: VideoProject) {
    if (activeReferenceId !== project.referenceId) setReferencia(null);
    setProjectVideo(project.referenceId);
    setProvider(project.provider);
    setTemaGuion(project.topic || project.title);
    setNuevoPromptTexto(project.prompt || PROMPT_BASE);
    setProjectId(project.id); setProjectReference(project.character); setProjectLoad((n) => n + 1);
    setReferencesReady(false); setGuion(project.script); setVideoRender(null);
    setCharacterReference(project.character);
    setMediosEscena(Object.fromEntries(project.sceneMedia.flatMap((media, i) => media ? [[i, media]] : [])));
  }
  function editScene(index: number, changes: Partial<GuionVertical["escenas"][number]>) {
    setGuion((current) => {
      if (!current) return current;
      const scenes = current.escenas.map((scene, i) => i === index ? { ...scene, ...changes } : scene);
      return { ...current, escenas: scenes, duracionTotalSegundos: scenes.reduce((n, scene) => n + scene.segundos, 0) };
    });
    setVideoRender(null);
  }
  function moveScene(index: number, offset: number) {
    if (!guion) return;
    const target = index + offset;
    if (target < 0 || target >= guion.escenas.length) return;
    const scenes = [...guion.escenas]; [scenes[index], scenes[target]] = [scenes[target], scenes[index]];
    const media = { ...mediosEscena };
    const first = media[index]; const second = media[target];
    if (second) media[index] = second; else delete media[index];
    if (first) media[target] = first; else delete media[target];
    setMediosEscena(media); setVideoRender(null);
    setGuion({ ...guion, escenas: scenes.map((scene, i) => ({ ...scene, numero: i + 1 })) });
  }

  const renderizar = async () => {
    if (!guion) return;
    if (guion.escenas.reduce((n, scene) => n + scene.segundos, 0) > 180) { setMensaje("El video no puede superar 180 segundos. Ajusta la duración de las escenas."); return; }
    try {
      setRenderizando(true);
      setMensaje(null);
      const res = await pedir<{ medio: { id: string; nombre: string } }>("/api/radar/render", {
        guion,
        mediosPorEscena: guion.escenas.map((_, i) => mediosEscena[i]?.id ?? null),
      });
      setVideoRender({ id: res.medio.id, nombre: res.medio.nombre });
      setMensaje(tr("ez_lab_render_listo"));
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error al renderizar el video.");
    } finally {
      setRenderizando(false);
    }
  };

  const generarImagen = async (i: number) => {
    if (!guion || !referencesReady) return;
    try {
      setGenerandoEscena(i);
      setMensaje(null);
      const esc = guion.escenas[i];
      const res = await pedir<{ medio: { id: string; mime: string } }>("/api/radar/escenas/imagen", {
        promptVisual: esc.promptVisual,
        titulo: guion.titulo,
        numero: esc.numero,
        characterReference,
      });
      setMediosEscena((prev) => ({ ...prev, [i]: res.medio }));
      setVideoRender(null);
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "No se pudo generar la imagen.");
    } finally {
      setGenerandoEscena(null);
    }
  };

  const generarTodas = async () => {
    if (!guion) return;
    for (let i = 0; i < guion.escenas.length; i++) if (!mediosEscena[i]) await generarImagen(i);
  };

  // Tu propio archivo para una escena (imagen o video tuyo o con permiso).
  const subirArchivo = async (i: number, archivo: File | undefined) => {
    if (!archivo) return;
    try {
      setGenerandoEscena(i);
      setMensaje(null);
      const datos = new FormData();
      datos.append("archivo", archivo);
      datos.append("licencia", "Material propio o con permiso, subido para el Laboratorio.");
      const respuesta = await fetch("/api/granjas/medios", { method: "POST", body: datos });
      const json = (await respuesta.json().catch(() => ({}))) as { medio?: { id: string; mime: string }; error?: string };
      if (!respuesta.ok || !json.medio) throw new Error(json.error || `Error ${respuesta.status}`);
      setMediosEscena((prev) => ({ ...prev, [i]: json.medio! }));
      setVideoRender(null);
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "No se pudo subir el archivo.");
    } finally {
      setGenerandoEscena(null);
    }
  };

  const enviarARevision = async () => {
    if (!videoRender) return;
    try {
      setEnviando(true);
      setMensaje(null);
      const res = await pedir<{ granjaId: string }>("/api/radar/enviar", {
        medioId: videoRender.id,
        texto: textoPublicacion,
        canales: canalesPublicacion,
      });
      setMensaje(tr("ez_lab_enviado"));
      onAbrirGranja?.(res.granjaId);
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "No se pudo enviar a revisión.");
    } finally {
      setEnviando(false);
    }
  };

  const registrarResultado = async (calificacion: "funciono" | "no_funciono" | "regular") => {
    if (!versionActiva) return;
    try {
      await pedir("/api/radar/laboratorio/experimentos", {
        versionId: versionActiva.id,
        calificacion,
        aprendizajes: calificacion === "funciono" ? "Buen enganche 0-3s" : "Faltó retención",
      });
      setMensaje(`Resultado registrado como «${calificacion}».`);
      const resExp = await pedir<{ experimentos: PromptExperimento[] }>(
        `/api/radar/laboratorio/experimentos?versionId=${versionActiva.id}`,
      );
      setExperimentos(resExp.experimentos || []);
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "Error al registrar resultado.");
    }
  };

  const handleCrearFamilia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaFamNombre.trim()) return;
    try {
      const res = await pedir<{ familia: PromptFamilia; version: PromptVersion }>(
        "/api/radar/laboratorio",
        {
          accion: "crear_familia",
          nombre: nuevaFamNombre.trim(),
          tipo: nuevaFamTipo,
          nichoId: nichoSeleccionado,
          // Lo escrito en el editor pasa a ser la v1; sin texto, el servidor usa uno base.
          ...(nuevoPromptTexto.trim().length >= 10 && !versionActiva ? { promptInicial: nuevoPromptTexto.trim() } : {}),
        },
      );
      setMostrarNuevaFamilia(false);
      setNuevaFamNombre("");
      setMensaje(`Familia «${res.familia.nombre}» creada.`);
      cargarDatos();
    } catch (err) {
      setMensaje(err instanceof Error ? err.message : "Error al crear familia de prompts.");
    }
  };

  return (
    <div className="ez-lab-layout">
      <StoryEditor onReview={onAbrirGranja} />
      {/* Banner / Header */}
      <div className="ez-radar-banner">
        <div className="ez-radar-banner-info">
          <FlaskConical size={22} className="text-blue-400" />
          <div>
            <h3>{tr("ez_lab_titulo")}</h3>
            <p>{tr("ez_lab_subtitulo")}</p>
          </div>
        </div>
        <div className="ez-radar-banner-actions">
          <button
            type="button"
            className="ep-boton ep-secundario"
            onClick={() => setMostrarNuevaFamilia((v) => !v)}
          >
            <Plus size={15} />
            {tr("ez_lab_nueva_familia")}
          </button>
          <button
            type="button"
            className="ep-boton ep-primario"
            disabled={analizando || !versionActiva}
            title={!versionActiva ? tr("ez_lab_proponer_ayuda") : undefined}
            onClick={proponerMejora}
          >
            <Sparkles size={15} className={analizando ? "animate-spin" : ""} />
            {analizando ? tr("ez_lab_analizando") : tr("ez_lab_proponer_mejora")}
          </button>
        </div>
      </div>
      {!versionActiva && familias.length === 0 && (
        <p className="text-xs text-zinc-500">{tr("ez_lab_proponer_ayuda")}</p>
      )}

      {mensaje && (
        <div className="p-3 rounded-lg bg-blue-900/30 border border-blue-500/30 text-blue-200 text-sm">
          {mensaje}
        </div>
      )}

      {referencia && (
        <div className="ez-lab-referencia">
          {referencia.miniatura && (
            <img src={referencia.miniatura} alt="" className="ez-lab-referencia-foto" />
          )}
          <div className="flex flex-col gap-1 flex-1">
            <span className="text-xs text-zinc-500">{tr("ez_lab_referencia")}</span>
            <strong className="text-sm">{referencia.titulo}</strong>
            <span className="text-xs text-zinc-500">
              {referencia.autor} · {referencia.vistasDia.toLocaleString("es")} vistas/día
              {referencia.ratioDespegue > 0 ? ` · ${referencia.ratioDespegue.toFixed(1)}× su canal` : ""}
            </span>
            <span className="text-xs text-zinc-500">{tr("ez_lab_referencia_ayuda")}</span>
          </div>
          <div className="flex flex-col gap-2">
            <a className="ep-boton ep-secundario text-xs" href={referencia.url} target="_blank" rel="noopener noreferrer">
              <ArrowUpRight size={14} />
              {tr("ez_lab_ver_original")}
            </a>
            <button
              type="button"
              className="ep-boton ep-secundario text-xs"
              onClick={() => {
                setReferencia(null);
                setProjectVideo(null);
                onQuitarReferencia?.();
              }}
            >
              <X size={14} />
              {tr("ez_lab_quitar_referencia")}
            </button>
          </div>
        </div>
      )}

      {/* Selector de nicho */}
      <div className="ez-radar-nichos">
        {nichos.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`ez-radar-chip ${nichoSeleccionado === n.id ? "activo" : ""}`}
            onClick={() => setNichoSeleccionado(n.id)}
          >
            {n.nombre}
          </button>
        ))}
      </div>

      {/* Modal / formulario nueva familia */}
      {mostrarNuevaFamilia && (
        <form onSubmit={handleCrearFamilia} className="ez-radar-import-box">
          <h4 className="font-semibold text-sm">{tr("ez_lab_nueva_familia_titulo")}</h4>
          <input
            type="text"
            className="ez-radar-textarea"
            style={{ minHeight: "40px" }}
            placeholder={tr("ez_lab_familia_nombre_placeholder")}
            value={nuevaFamNombre}
            onChange={(e) => setNuevaFamNombre(e.target.value)}
          />
          <div className="flex gap-2">
            {(["guion", "escenas_imagen", "gancho_copy", "video"] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`ez-radar-chip ${nuevaFamTipo === t ? "activo" : ""}`}
                onClick={() => setNuevaFamTipo(t)}
              >
                {tr(`ez_lab_tipo_${t}`)}
              </button>
            ))}
          </div>
          {!versionActiva && <p className="text-xs text-zinc-500">{tr("ez_lab_familia_desde_editor")}</p>}
          <div className="flex gap-2">
            <button type="submit" className="ep-boton ep-primario">
              {tr("ez_guardar")}
            </button>
            <button
              type="button"
              className="ep-boton ep-secundario"
              onClick={() => setMostrarNuevaFamilia(false)}
            >
              {tr("p_cancelar")}
            </button>
          </div>
        </form>
      )}

      {/* Grid principal: Versiones e Historial a la izquierda, Editor y Guion a la derecha */}
      <div className="ez-lab-grid">
        <div className="ez-lab-sidebar">
          {/* Selector de familias */}
          <div className="ez-lab-panel">
            <h4>{tr("ez_lab_familias_prompts")}</h4>
            {familias.length === 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-zinc-500">{tr("ez_lab_familias_vacio")}</p>
                <button
                  type="button"
                  className="ep-boton ep-secundario"
                  onClick={() => {
                    const nicho = nichos.find((n) => n.id === nichoSeleccionado);
                    if (nicho && !nuevaFamNombre.trim()) setNuevaFamNombre(nicho.nombre);
                    setMostrarNuevaFamilia(true);
                  }}
                >
                  <Plus size={15} />
                  {tr("ez_lab_crear_primera_familia")}
                </button>
              </div>
            )}
            <div className="flex flex-col gap-1">
              {familias.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`ez-lab-version-btn ${familiaActiva === f.id ? "activa" : ""}`}
                  onClick={() => {
                    setFamiliaActiva(f.id);
                    const v = f.ultimaVersion ?? f.versiones?.[0] ?? null;
                    seleccionarVersion(v!);
                  }}
                >
                  <span className="font-medium text-xs">{f.nombre}</span>
                  <span className="text-zinc-500 text-xs">v{f.versiones.length}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Historial de versiones */}
          {familiaActiva && (
            <div className="ez-lab-panel">
              <h4>{tr("ez_lab_versiones_historial")}</h4>
              <div className="ez-lab-versiones-lista">
                {familias
                  .find((f) => f.id === familiaActiva)
                  ?.versiones.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      className={`ez-lab-version-btn ${versionActiva?.id === v.id ? "activa" : ""}`}
                      onClick={() => seleccionarVersion(v)}
                    >
                      <div className="flex flex-col">
                        <span className="font-semibold text-xs">v{v.version}</span>
                        <span className="text-zinc-400 text-xs truncate max-w-[180px]">
                          {v.cambios || "Sin cambios declarados"}
                        </span>
                      </div>
                      <span className="text-zinc-500 text-xs">{v.modeloOrigen}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}

          {/* Registro rápido de resultados */}
          {versionActiva && (
            <div className="ez-lab-panel">
              <h4>{tr("ez_lab_calificar_version")}</h4>
              <p className="text-xs text-zinc-400">{tr("ez_lab_calificar_desc")}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="ep-boton ep-secundario flex-1 text-xs"
                  onClick={() => registrarResultado("funciono")}
                >
                  <ThumbsUp size={14} className="text-green-400" />
                  {tr("ez_lab_funciono")}
                </button>
                <button
                  type="button"
                  className="ep-boton ep-secundario flex-1 text-xs"
                  onClick={() => registrarResultado("no_funciono")}
                >
                  <ThumbsDown size={14} className="text-red-400" />
                  {tr("ez_lab_no_funciono")}
                </button>
              </div>

              {experimentos.length > 0 && (
                <div className="mt-2 flex flex-col">
                  <span className="text-xs text-zinc-500 mb-1">
                    {tr("ez_lab_experimentos_recientes")} ({experimentos.length})
                  </span>
                  {experimentos.slice(0, 4).map((exp) => (
                    <div key={exp.id} className="ez-lab-experimento-item">
                      <span>{exp.aprendizajes || exp.calificacion}</span>
                      <span
                        className={`text-xs ${
                          exp.calificacion === "funciono"
                            ? "text-green-400"
                            : exp.calificacion === "no_funciono"
                            ? "text-red-400"
                            : "text-zinc-400"
                        }`}
                      >
                        {exp.calificacion}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Columna derecha: Editor de Prompt & Guion vertical */}
        <div className="flex flex-col gap-4">
          {/* Tarjeta del editor de prompt */}
          <div className="ez-lab-panel">
            <h4>
              <span>
                {versionActiva ? `Prompt v${versionActiva.version}` : tr("ez_lab_prompt_editor")}
              </span>
              <span className="text-xs text-zinc-500 font-normal">
                {versionActiva?.hipotesis && `Hipótesis: ${versionActiva.hipotesis}`}
              </span>
            </h4>

            <textarea
              className="ez-lab-textarea"
              value={nuevoPromptTexto}
              onChange={(e) => setNuevoPromptTexto(e.target.value)}
              placeholder={PROMPT_BASE}
            />

            <label>Proveedor del guion
              <select value={provider} disabled={generandoGuion} onChange={(e) => setProvider(e.target.value as VideoProject["provider"])}>
                {proveedores.map(p => <option key={p} value={p}>{tr(`p_${p}`)}</option>)}
              </select>
            </label>
            <p>{tr(`p_${provider}Ayuda`)}</p>
            <CharacterReferences key={`${projectId ?? familiaActiva ?? "general"}:${projectLoad}`} scope={projectId ?? familiaActiva ?? "general"} initialReference={projectReference} onChange={setCharacterReference} onReady={setReferencesReady} disabled={generandoEscena !== null || generandoGuion} />
            <div className="ez-lab-actions-bar">
              <input
                type="text"
                className="ez-radar-textarea flex-1"
                style={{ minHeight: "38px" }}
                placeholder={tr("ez_lab_tema_placeholder")}
                value={temaGuion}
                onChange={(e) => setTemaGuion(e.target.value)}
              />
              <button
                type="button"
                className="ep-boton ep-primario"
                disabled={generandoGuion}
                onClick={generarGuion}
              >
                <Film size={15} className={generandoGuion ? "animate-spin" : ""} />
                {generandoGuion ? tr("ez_lab_generando_guion") : tr("ez_lab_generar_guion_btn")}
              </button>
            </div>
          </div>

          {/* Propuesta de mejora sugerida por Claude / Codex */}
          {propuesta && (
            <div className="ez-lab-propuesta-box">
              <h5>
                <Sparkles size={16} />
                {tr("ez_lab_propuesta_mejora_titulo")}
              </h5>

              <div className="text-xs text-zinc-300">
                <strong>{tr("ez_lab_que_funciona")}:</strong>
                <ul className="list-disc pl-4 mt-1 space-y-0.5">
                  {propuesta.queEstaFuncionando.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="text-xs text-zinc-300">
                <strong>{tr("ez_lab_que_evitar")}:</strong>
                <ul className="list-disc pl-4 mt-1 space-y-0.5">
                  {propuesta.queEstaCayendo.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="bg-black/40 p-3 rounded-lg border border-blue-500/20 text-xs font-mono text-zinc-200">
                <p className="font-semibold text-blue-300 mb-1">
                  Cambios: {propuesta.propuestaVersion.cambios}
                </p>
                <p className="text-zinc-400 mb-2">
                  Hipótesis: {propuesta.propuestaVersion.hipotesis}
                </p>
                <div className="max-h-40 overflow-y-auto whitespace-pre-wrap">
                  {propuesta.propuestaVersion.textoPrompt}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  className="ep-boton ep-primario text-xs"
                  onClick={adoptarPropuesta}
                >
                  <CheckCircle2 size={14} />
                  {tr("ez_lab_adoptar_version")}
                </button>
                <button
                  type="button"
                  className="ep-boton ep-secundario text-xs"
                  onClick={() => setPropuesta(null)}
                >
                  {tr("p_cancelar")}
                </button>
              </div>
            </div>
          )}

          {/* Vista previa de guion vertical generado */}
          <VideoProjects instructions={[temaGuion, nuevoPromptTexto.trim() || PROMPT_BASE, characterReference.name, characterReference.instructions, referencia?.url].filter(Boolean).join("\n\n")} referenceUrl={referencia?.url} photoIds={characterReference.mediaIds} draft={guion ? { provider, topic: temaGuion, prompt: nuevoPromptTexto.trim() || PROMPT_BASE, referenceId: referencia?.id ?? null, title: guion.titulo, script: guion, character: characterReference, sceneMedia: guion.escenas.map((_, i) => mediosEscena[i] ?? null) } : null} projectId={projectId} disabled={renderizando || generandoEscena !== null || generandoGuion || !referencesReady} onOpen={openProject} onSaved={(id) => { setProjectReference(characterReference); setProjectId(id); }} />
          {guion && (
            <div className="ez-lab-panel">
              <h4>
                <span>
                  {tr("ez_lab_guion_generado")}: «{guion.titulo}»
                </span>
                <span className="text-xs text-zinc-400">
                  {guion.duracionTotalSegundos} s · Gancho: {guion.gancho0a3s.slice(0, 30)}...
                </span>
              </h4>

              <div className="ez-lab-guion-display">
                {guion.escenas.map((esc, i) => (
                  <div key={esc.numero} className="ez-lab-escena-row">
                    <div className="ez-lab-escena-medio">
                      {mediosEscena[i]?.mime.startsWith("image/") ? (
                        <img src={`/api/granjas/medios/${mediosEscena[i].id}?thumbnail=160`} alt="" />
                      ) : mediosEscena[i] ? (
                        <video src={`/api/granjas/medios/${mediosEscena[i].id}`} muted playsInline preload="metadata" />
                      ) : (
                        <span>{generandoEscena === i ? "…" : "—"}</span>
                      )}
                    </div>
                    <span className="ez-lab-escena-badge">
                      #{esc.numero} · {esc.segundos}s
                    </span>
                    <div className="flex flex-col gap-1 flex-1">
                      <div className="text-xs font-semibold text-zinc-200">
                        {esc.textoPantalla || "—"}
                      </div>
                      <div className="text-xs text-zinc-400 italic">
                        {esc.narracion}
                      </div>
                      <div className="text-xs text-blue-300 font-mono">
                        Visual: {esc.promptVisual}
                      </div>
                      <fieldset className="ez-scene-editor" disabled={renderizando || generandoEscena !== null}>
                        <legend>Editar escena {i + 1}</legend>
                        <label>Duración (segundos)<input type="number" min={1} max={60} value={esc.segundos} onChange={(e) => editScene(i, { segundos: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })} /></label>
                        <label>Narración<textarea value={esc.narracion} onChange={(e) => editScene(i, { narracion: e.target.value })} /></label>
                        <label>Texto en pantalla<input value={esc.textoPantalla} onChange={(e) => editScene(i, { textoPantalla: e.target.value })} /></label>
                        <label>Acción y descripción visual<textarea value={esc.promptVisual} onChange={(e) => editScene(i, { promptVisual: e.target.value })} /></label>
                        <button type="button" className="ep-boton" disabled={i === 0} onClick={() => moveScene(i, -1)}>Subir escena</button>
                        <button type="button" className="ep-boton" disabled={i === guion.escenas.length - 1} onClick={() => moveScene(i, 1)}>Bajar escena</button>
                      </fieldset>
                      <div className="flex gap-2 mt-1">
                        <button
                          type="button"
                          className="ep-boton ep-secundario text-xs"
                          disabled={renderizando || generandoEscena !== null || !referencesReady}
                          onClick={() => void generarImagen(i)}
                        >
                          <Sparkles size={12} className={generandoEscena === i ? "animate-spin" : ""} />
                          {tr(mediosEscena[i] ? "ez_lab_regenerar_imagen" : "ez_lab_generar_imagen")}
                        </button>
                        <label className="ep-boton ep-secundario text-xs ez-lab-subir">
                          <ImagePlus size={12} />
                          {tr("ez_lab_subir_archivo")}
                          <input
                            type="file"
                            accept="image/*,video/*"
                            disabled={renderizando || generandoEscena !== null || !referencesReady}
                            onChange={(e) => {
                              void subirArchivo(i, e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="ez-lab-actions-bar">
                <button
                  type="button"
                  className="ep-boton ep-secundario"
                  disabled={generandoEscena !== null || !referencesReady || guion.escenas.every((_, i) => mediosEscena[i])}
                  onClick={() => void generarTodas()}
                >
                  <Sparkles size={15} className={generandoEscena !== null ? "animate-spin" : ""} />
                  {tr("ez_lab_generar_todas")}
                </button>
                <button type="button" className="ep-boton ep-primario" disabled={renderizando || generandoEscena !== null} onClick={renderizar}>
                  <Clapperboard size={15} className={renderizando ? "animate-spin" : ""} />
                  {renderizando ? tr("ez_lab_renderizando") : tr(videoRender ? "ez_lab_renderizar_otra_vez" : "ez_lab_renderizar")}
                </button>
                <span className="text-xs text-zinc-500">{tr("ez_lab_renderizar_ayuda")}</span>
              </div>

              {videoRender && (
                <div className="ez-lab-video">
                  <video src={`/api/granjas/medios/${videoRender.id}`} controls playsInline preload="metadata">
                    <track kind="captions" />
                  </video>
                  <a className="ep-boton ep-secundario text-xs" href={`/api/granjas/medios/${videoRender.id}`} download={videoRender.nombre}>
                    {tr("ez_lab_descargar_video")}
                  </a>
                </div>
              )}

              {videoRender && (
                <div className="ez-lab-publicar">
                  <h4>
                    <span>{tr("ez_lab_publicar_titulo")}</span>
                  </h4>
                  <textarea
                    className="ez-lab-textarea"
                    style={{ minHeight: "110px" }}
                    value={textoPublicacion}
                    maxLength={2200}
                    onChange={(e) => setTextoPublicacion(e.target.value)}
                    aria-label={tr("ez_lab_texto_publicacion")}
                    placeholder={tr("ez_lab_texto_publicacion")}
                  />
                  <div className="flex gap-2 items-center">
                    {["tiktok", "instagram", "youtube", "facebook"].map((c) => (
                      <label key={c} className="ez-lab-canal">
                        <input
                          type="checkbox"
                          checked={canalesPublicacion.includes(c)}
                          onChange={(e) =>
                            setCanalesPublicacion((prev) => (e.target.checked ? [...prev, c] : prev.filter((x) => x !== c)))
                          }
                        />
                        <span className="capitalize">{c}</span>
                      </label>
                    ))}
                  </div>
                  <div className="ez-lab-actions-bar">
                    <button
                      type="button"
                      className="ep-boton ep-primario"
                      disabled={enviando || !textoPublicacion.trim() || !canalesPublicacion.length}
                      onClick={() => void enviarARevision()}
                    >
                      <Send size={15} />
                      {enviando ? tr("ez_lab_enviando") : tr("ez_lab_enviar_revision")}
                    </button>
                    <span className="text-xs text-zinc-500">{tr("ez_lab_enviar_ayuda")}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
