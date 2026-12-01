"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { Settings2, Trash2 } from "lucide-react";
import type { Encargo } from "@/lib/produccion/modelo";
import type { Granja } from "@/lib/granjas/modelo";
import type { GastoGranja } from "@/lib/granjas/consumo";
import { farmPurpose } from "@/lib/granjas/purposes";
import { leerResumenGranjas, pedir, resumenGranjasGuardado } from "../granjas/cliente";
import { claseDeAgente, claseDePurpose, estadoNota, infoClase, type Clase, type Tema } from "./clases";
import { RoomProcedurePreview } from "./room-procedure-preview";
import { ClipsProcedurePreview } from "./clips-procedure-preview";
import { RadarProcedurePreview } from "./radar-procedure-preview";
import { EventosProcedurePreview } from "./eventos-procedure-preview";
import { Modal } from "../ui";
import "./oficina.css";

const cifra = new Intl.NumberFormat("es-SV", { notation: "compact", maximumFractionDigits: 1 });
const sumarGasto = (gastos: (GastoGranja | undefined)[]): GastoGranja => {
  const total: GastoGranja = { gemini: { tokens: 0, llamadas: 0, errores: 0 }, claude: { tokens: 0, llamadas: 0, errores: 0 }, astra: { tokens: 0, llamadas: 0, errores: 0 }, total: 0 };
  for (const g of gastos) {
    if (!g) continue;
    for (const ia of ["gemini", "claude", "astra"] as const) {
      total[ia].tokens += g[ia].tokens;
      total[ia].llamadas += g[ia].llamadas;
      total[ia].errores += g[ia].errores;
    }
    total.total += g.total;
  }
  return total;
};

/** Franja compacta bajo la viñeta: tokens totales y, por IA, tokens y llamadas (Astra casi nunca informa tokens). */
function GastoFila({ gasto }: { gasto: GastoGranja }) {
  const llamadas = gasto.gemini.llamadas + gasto.claude.llamadas + gasto.astra.llamadas;
  if (!llamadas) return <div className="of-gasto"><span className="of-gasto-titulo">Gasto de IA</span><span className="of-gasto-vacio">Sin gasto todavía</span></div>;
  return (
    <div className="of-gasto" aria-label="Gasto de IA de esta granja">
      <span className="of-gasto-titulo">Gasto de IA</span>
      <strong className="of-gasto-total">{cifra.format(gasto.total)} <small>tokens</small></strong>
      {(["gemini", "claude", "astra"] as const).map((ia) => {
        const g = gasto[ia];
        return (
          <span key={ia} className={`of-gasto-ia of-gasto-${ia} ${g.llamadas ? "" : "of-gasto-cero"}`} title={`${nombreGasto[ia]}: ${g.tokens.toLocaleString("es-SV")} tokens en ${g.llamadas} llamada${g.llamadas === 1 ? "" : "s"}${g.errores ? ` (${g.errores} con error)` : ""}`}>
            <i aria-hidden="true" />
            {nombreGasto[ia]}
            <b>{g.tokens ? cifra.format(g.tokens) : g.llamadas ? "—" : "0"}</b>
            <small>· {g.llamadas} {g.llamadas === 1 ? "uso" : "usos"}</small>
          </span>
        );
      })}
    </div>
  );
}
const nombreGasto = { gemini: "Gemini", claude: "Claude", astra: "Astra" } as const;

const nombreIA: Record<string, string> = { astra: "Codex", claude: "Claude", gemini: "Gemini", manual: "Tú", local: "Sin IA" };
const ropa = ["#7760d8", "#3f8f6b", "#d9822b", "#3b82c4"];
const pelo = ["#4a2f22", "#1d1d22", "#a5591c", "#6d6d6d"];
const piel = ["#f1c7a0", "#c98e62", "#e8b48a", "#8d5a3b"];
const gamer = (t: Tema) => t === "gamerMorado" || t === "gamerCian";

type Puesto = { id: string; rol: string; ia: string; revisor: boolean };
type Nota = { id: string; titulo: string; etiqueta: string };

function puestosDe(g: Granja): Puesto[] {
  const nodos = g.grafo.nodos
    .filter((n) => n.tipo === "agente" || n.tipo === "revision")
    .sort((a, b) => a.posicion.x - b.posicion.x || a.posicion.y - b.posicion.y);
  if (!nodos.length) return [];
  const lista = nodos.map((n) => ({
    id: n.id,
    rol: n.titulo,
    ia: n.tipo === "revision" ? "Tú" : (nombreIA[n.proveedor] ?? n.proveedor),
    revisor: n.tipo === "revision",
  }));
  if (!lista.some((p) => p.revisor)) lista.push({ id: `${g.id}-revisor`, rol: "Revisor", ia: "Tú", revisor: true });
  return lista.slice(0, 6);
}

/** Cabeza pixelada asomada por encima del monitor. Con audífonos en los setups gamer. */
function Cabeza({ i, tema }: { i: number; tema: Tema }) {
  const audif = gamer(tema) ? "#1b1b1f" : "transparent";
  return (
    <svg width="72" height="66" viewBox="0 0 12 11" aria-hidden="true" className="of-cabeza-svg">
      <rect x="3" y="0" width="6" height="2" fill={pelo[i % 4]} />
      <rect x="2" y="1" width="8" height="2" fill={pelo[i % 4]} />
      <rect x="2" y="3" width="8" height="4" fill={piel[(i + 1) % 4]} />
      <rect x="4" y="4" width="1" height="1" fill="#1b1b1f" />
      <rect x="7" y="4" width="1" height="1" fill="#1b1b1f" />
      <rect x="1" y="2" width="1" height="4" fill={audif} />
      <rect x="10" y="2" width="1" height="4" fill={audif} />
      {gamer(tema) && <rect x="2" y="0" width="8" height="1" fill="#1b1b1f" />}
      <rect x="1" y="7" width="10" height="4" fill={ropa[i % 4]} />
    </svg>
  );
}

function Escritorio({ p, i, tema, notas, estado, papel }: { p: Puesto; i: number; tema: Tema; notas: Nota[]; estado: "trabajando" | "esperando" | "tu"; papel: string }) {
  return (
    <div className="of-puesto">
      <div className="of-escena-puesto">
        <span className="of-halo" aria-hidden="true" />
        <div className={`of-cabeza ${estado === "trabajando" ? "of-trabaja" : ""}`}>
          <Cabeza i={i} tema={tema} />
          <span className={`of-estado of-estado-${estado}`} aria-hidden="true" />
        </div>
        <div className="of-monitor">
          {notas.length === 0 && <span className="of-marca">ezrá</span>}
          {notas.map((n, k) => (
            <span key={n.id} className="of-mini" style={{ background: papel, "--pi-giro": `${k % 2 ? 2.5 : -3}deg` } as CSSProperties}>
              <small>{n.etiqueta}</small>
              {n.titulo}
            </span>
          ))}
        </div>
        <span className="of-pie" aria-hidden="true" />
        {gamer(tema) && i % 2 === 1 && (
          <span className="of-torre" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
        {tema === "clasico" && i === 0 && (
          <svg className="of-lampara" width="40" height="56" viewBox="0 0 10 14" aria-hidden="true">
            <rect x="1" y="0" width="7" height="3" fill="#2f6b4f" />
            <rect x="2" y="3" width="5" height="1" fill="#f6d77a" />
            <rect x="4" y="4" width="1" height="8" fill="#b08a3e" />
            <rect x="2" y="12" width="5" height="2" fill="#b08a3e" />
          </svg>
        )}
        {tema === "clasico" && i > 0 && <span className="of-papeles" aria-hidden="true" />}
        {tema === "creativo" && i === 0 && (
          <svg className="of-planta" width="34" height="44" viewBox="0 0 8 11" aria-hidden="true">
            <rect x="1" y="0" width="2" height="3" fill="#5f9e6e" />
            <rect x="5" y="1" width="2" height="3" fill="#5f9e6e" />
            <rect x="3" y="2" width="2" height="4" fill="#4a8a5c" />
            <rect x="1" y="6" width="6" height="5" fill="#e8a7b8" />
          </svg>
        )}
        <span className="of-mesa" aria-hidden="true" />
      </div>
      <div className="of-rotulo">
        <strong>{p.rol}</strong>
        <span>
          {p.ia} · {estado === "trabajando" ? "Trabajando" : estado === "tu" ? "Te necesita" : "Esperando"}
        </span>
      </div>
    </div>
  );
}

/**
 * La oficina: una sala por granja activa, con su setup (gamer, clásico o creativo). Los post-its de
 * Encargos van pegados en la parte trasera de los monitores: en fila en el primero, el que se está
 * haciendo en el primer agente, y los que esperan revisión en el tuyo.
 */
export function Oficina({
  encargos,
  ejecutandoId,
  onEntrar,
  onConfigurar,
  onConfigurarGranja,
}: {
  encargos: Encargo[];
  ejecutandoId: string | null;
  onEntrar: (clase: Clase, nombre: string, id: string) => void;
  onConfigurar: () => void;
  onConfigurarGranja: (id: string) => void;
}) {
  // Se dibuja al instante con la última lectura de la pestaña y se refresca enseguida.
  const [granjas, setGranjas] = useState<Granja[] | null>(() => resumenGranjasGuardado()?.granjas ?? null);
  const [consumo, setConsumo] = useState<Record<string, GastoGranja>>(
    () => (resumenGranjasGuardado() as { consumo?: Record<string, GastoGranja> } | null)?.consumo ?? {},
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [removing, setRemoving] = useState<Granja[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newGoal, setNewGoal] = useState("");
  // «Mejorar con IA»: reescribe el objetivo como un prompt claro; se puede deshacer.
  const [improving, setImproving] = useState(false);
  const [originalGoal, setOriginalGoal] = useState<string | null>(null);
  const [newFormat, setNewFormat] = useState<"publicacion" | "carrusel" | "video">("publicacion");
  async function archiveSelection() {
    if (!removing) return;
    setBusy(true); setError("");
    try {
      const result = await pedir<{ granjas: Granja[] }>("/api/granjas", { accion: "archivar_seleccion", granjas: removing.map(({ id, revision }) => ({ id, revision })) });
      const ids = new Set(result.granjas.map((farm) => farm.id));
      setGranjas((current) => current?.map((farm) => ids.has(farm.id) ? result.granjas.find((changed) => changed.id === farm.id)! : farm) ?? null);
      setRemoving(null); setNotice(`${ids.size} ${ids.size === 1 ? "granja retirada" : "granjas retiradas"}. Puedes recuperarlas en Eliminadas.`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function restore(farm: Granja) {
    setBusy(true); setError("");
    try {
      const result = await pedir<{ granja: Granja }>("/api/granjas", { accion: "actualizar", id: farm.id, revision: farm.revision, estado: "activa" });
      setGranjas((current) => current?.map((entry) => entry.id === farm.id ? result.granja : entry) ?? null);
      setNotice(`«${farm.nombre}» restaurada. Su horario permanece apagado.`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function improveGoal() {
    setImproving(true);
    setError("");
    try {
      const anterior = newGoal;
      const result = await pedir<{ prompt: string }>("/api/granjas/mejorar-prompt", { texto: newGoal, nombre: newName.trim() || undefined, formato: newFormat });
      setOriginalGoal((prev) => prev ?? anterior);
      setNewGoal(result.prompt);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo mejorar el texto.");
    } finally {
      setImproving(false);
    }
  }
  async function createBlank() {
    setBusy(true); setError("");
    try {
      const result = await pedir<{ granja: Granja }>("/api/granjas", { accion: "crear", datos: { nombre: newName.trim(), objetivo: newGoal.trim(), formato: newFormat, canales: [], politicaFuentes: { dominios: [], maxFuentesPorPaso: 5 }, ajustes: { zonaHoraria: "America/El_Salvador", purpose: "custom" } }, grafo: { nodos: [], aristas: [] } });
      setCreating(false); setNewName(""); setNewGoal(""); setGranjas((current) => [result.granja, ...(current ?? [])]); onConfigurarGranja(result.granja.id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  useEffect(() => {
    let vigente = true;
    leerResumenGranjas()
      .then((r) => {
        if (!vigente) return;
        setGranjas(r.granjas);
        setConsumo((r as { consumo?: Record<string, GastoGranja> }).consumo ?? {});
        setError("");
      })
      .catch((e: Error) => {
        if (vigente) setError(e.message);
      });
    return () => {
      vigente = false;
    };
  }, [reload]);
  if (!granjas && error) return <div role="alert"><p className="of-aviso">No se pudieron leer las granjas: {error}</p><button type="button" className="of-boton" onClick={() => setReload((value) => value + 1)}>Reintentar</button></div>;
  if (!granjas) return <p className="of-aviso">Abriendo la oficina…</p>;
  const activas = granjas.filter((g) => g.estado !== "archivada");
  const porNombre = new Map<string, Granja>();
  for (const g of activas) {
    const previa = porNombre.get(g.nombre);
    if (!previa || previa.actualizado < g.actualizado) porNombre.set(g.nombre, g);
  }
  const repetidas = activas.length - porNombre.size;
  const salas = [...porNombre.values()];
  return (
    <div className="of-oficina">
      <div className="of-oficina-barra">
        <p>Crea tus granjas con el objetivo y los pasos que necesites. Puedes quitar las actuales y empezar con un flujo vacío.</p>
        <button type="button" className="of-boton" disabled={busy} onClick={() => { setError(""); setOriginalGoal(null); setCreating(true); }}>Crear desde cero</button>
        {activas.length > 0 && <button type="button" className="of-boton of-boton-claro" disabled={busy} onClick={() => { setError(""); setRemoving(activas); }}>Eliminar todas de la vista</button>}
        <button type="button" className="of-boton of-boton-claro" onClick={onConfigurar}>
          Ver referencias e importar
        </button>
      </div>
      {error && !removing && !creating && <p className="of-aviso" role="alert">{error}</p>}
      {notice && <p className="of-aviso" role="status">{notice}</p>}
      {repetidas > 0 && (
        <p className="of-aviso">
          Hay {repetidas} {repetidas === 1 ? "granja repetida" : "granjas repetidas"} con el mismo nombre; aquí se muestra la más reciente de cada una. Al eliminar una sala se retirarán también sus copias del mismo nombre.
        </p>
      )}
      {salas.length === 0 && <p className="of-aviso">Tu oficina está vacía. Usa «Crear desde cero» para definir la primera granja.</p>}
      {salas.map((g) => {
        const clase = claseDePurpose(farmPurpose(g));
        const info = infoClase[clase];
        const puestos = puestosDe(g);
        const postPreview = g.formato === "publicacion" && ["custom", "instagram_post", "facebook_post", "post_instagram_eventos"].includes(farmPurpose(g));
        const clipsPreview = farmPurpose(g) === "clips";
        const radarPreview = farmPurpose(g) === "radar_viral";
        const eventosPreview = farmPurpose(g) === "eventos_el_salvador";
        const demo = postPreview || clipsPreview || radarPreview || eventosPreview;
        const suyos = encargos.filter((e) => e.estado !== "rechazado" && e.estado !== "aprobado" && claseDeAgente(e.agente) === clase);
        const estados = suyos.map((e) => ({ e, s: estadoNota(e, e.id === ejecutandoId) }));
        const nota = (e: Encargo, etiqueta: string): Nota => ({ id: e.id, titulo: e.titulo, etiqueta });
        const trabajando = estados.filter((x) => x.s === "trabajando").map((x) => nota(x.e, "ahora"));
        const fila = estados.filter((x) => x.s === "fila" || x.s === "cambios").map((x) => nota(x.e, "en fila"));
        const revisar = estados.filter((x) => x.s === "revisar").map((x) => nota(x.e, "revisar"));
        const activo = puestos.findIndex((p) => !p.revisor);
        return (
          <section key={g.id} className={`of-sala ${demo ? "of-sala-post-compact" : ""}`} aria-label={g.nombre}>
            <div className="of-vineta" style={{ "--vineta": info.papel[0], "--vineta-borde": info.papel[2] } as CSSProperties}>
              <header className="of-sala-cabecera">
                <span className="of-punto" style={{ background: info.papel[1] }} aria-hidden="true" />
                <div className="of-room-heading">
                  <h2>{g.nombre}</h2>
                  <p>{g.objetivo.length > 220 ? `${g.objetivo.slice(0, 180)}…` : g.objetivo || info.descripcion}{g.estado === "pausada" ? " · En pausa" : ""}</p>
                  {g.objetivo.length > 220 && <details className="of-goal-details"><summary>Ver instrucciones completas</summary><p>{g.objetivo}</p></details>}
                </div>
                <div className="of-room-actions">
                <button type="button" className="of-boton of-boton-claro" title="Configurar granja" onClick={() => onConfigurarGranja(g.id)}><Settings2 size={15} /><span>Configurar</span></button>
                <button type="button" className="of-boton of-boton-claro of-room-delete" aria-label={`Eliminar ${g.nombre}${activas.filter((farm) => farm.nombre === g.nombre).length > 1 ? " y sus copias" : ""}`} title="Eliminar granja" disabled={busy} onClick={() => { setError(""); setRemoving(activas.filter((farm) => farm.nombre === g.nombre)); }}><Trash2 size={15} /></button>
                <button type="button" className="of-boton" onClick={() => onEntrar(clase, g.nombre, g.id)}>
                  Entrar
                </button>
                </div>
              </header>
              <GastoFila gasto={sumarGasto(activas.filter((farm) => farm.nombre === g.nombre).map((farm) => consumo[farm.id]))} />
            </div>
            <div className={`of-escena of-tema-${info.tema}`}>
              {postPreview && <RoomProcedurePreview />}
              {clipsPreview && <ClipsProcedurePreview />}
              {radarPreview && <RadarProcedurePreview />}
              {eventosPreview && <EventosProcedurePreview />}
              {!demo && puestos.length === 0 && <p className="of-empty-room">Tu sala está vacía. Agrega y conecta tus pasos en Configurar.</p>}
              {!demo && puestos.map((p, i) => {
                const notas = p.revisor ? revisar : i === activo ? [...trabajando, ...(activo === 0 ? fila : [])] : i === 0 ? fila : [];
                const estado = p.revisor ? (revisar.length ? "tu" : "esperando") : i === activo && trabajando.length ? "trabajando" : "esperando";
                return <Escritorio key={p.id} p={p} i={i} tema={info.tema} notas={notas.slice(0, 2)} estado={estado} papel={info.papel[1]} />;
              })}
            </div>
          </section>
        );
      })}
      <details className="of-removed">
        <summary>Eliminadas · {granjas.filter((farm) => farm.estado === "archivada").length}</summary>
        <p>Se retiraron de la oficina. Conservan sus archivos e historial; restaurarlas no reactiva horarios.</p>
        {granjas.filter((farm) => farm.estado === "archivada").map((farm) => <div key={farm.id} className="of-removed-row"><span><strong>{farm.nombre}</strong><small>{farm.objetivo || "Sin objetivo definido"} · {new Date(farm.creado).toLocaleDateString("es-SV")}</small></span><button type="button" className="of-boton of-boton-claro" disabled={busy} onClick={() => void restore(farm)}>Restaurar</button></div>)}
      </details>
      <Modal open={Boolean(removing)} onClose={() => { if (!busy) setRemoving(null); }} label="Eliminar granjas de la vista" className="of-management-dialog">
        <h2>Eliminar {removing?.length === 1 ? "esta granja" : `estas ${removing?.length ?? 0} granjas`} de la vista</h2>
        <p>Se retirarán de la oficina y se apagarán sus horarios. Sus contenidos, fotos e historial se conservarán en Eliminadas para recuperarlos.</p>
        <ul>{removing?.map((farm) => <li key={farm.id}>{farm.nombre}</li>)}</ul>
        {error && <p role="alert">{error}</p>}
        <div className="of-management-actions"><button type="button" className="of-boton of-boton-claro" disabled={busy} onClick={() => setRemoving(null)}>Cancelar</button><button type="button" className="of-boton" disabled={busy} onClick={() => void archiveSelection()}>{busy ? "Retirando…" : "Eliminar de la vista"}</button>{error.includes("otra ventana") && <button type="button" className="of-boton of-boton-claro" disabled={busy} onClick={() => { setRemoving(null); setReload((value) => value + 1); }}>Recargar lista</button>}</div>
      </Modal>
      <Modal open={creating} onClose={() => { if (!busy) setCreating(false); }} label="Crear granja desde cero" className="of-management-dialog">
        <form onSubmit={(event) => { event.preventDefault(); void createBlank(); }}>
          <h2>Crear granja desde cero</h2>
          <p>Empieza sin agentes, fuentes ni destinos predefinidos. Después podrás agregar y conectar tus pasos en el editor.</p>
          <label>Nombre<input required minLength={2} maxLength={120} value={newName} onChange={(event) => setNewName(event.target.value)} disabled={busy} /></label>
          <label>¿Qué necesitas que haga?<textarea required maxLength={2000} rows={originalGoal === null ? 4 : 10} value={newGoal} onChange={(event) => setNewGoal(event.target.value)} disabled={busy || improving} /></label>
          <div className="of-mejorar">
            <button type="button" className="of-boton of-boton-claro" disabled={busy || improving || newGoal.trim().length < 5} onClick={() => void improveGoal()}>
              {improving ? "Mejorando… (10–30 s)" : originalGoal === null ? "✨ Mejorar con IA" : "✨ Mejorar otra vez"}
            </button>
            {originalGoal !== null && !improving && (
              <button type="button" className="of-boton of-boton-claro" disabled={busy} onClick={() => { setNewGoal(originalGoal); setOriginalGoal(null); }}>
                Deshacer
              </button>
            )}
            <small>{originalGoal === null ? "Escribe lo que quieres con tus palabras y la IA de tu Mac lo convierte en instrucciones claras. Podrás editarlo." : "Revisa y ajusta el texto antes de crear la granja."}</small>
          </div>
          <label>Qué vas a preparar<select value={newFormat} onChange={(event) => setNewFormat(event.target.value as typeof newFormat)} disabled={busy}><option value="publicacion">Publicaciones, textos e imágenes</option><option value="carrusel">Carruseles</option><option value="video">Videos</option></select></label>
          {error && <p role="alert">{error}</p>}
          <div className="of-management-actions"><button type="button" className="of-boton of-boton-claro" disabled={busy} onClick={() => setCreating(false)}>Cancelar</button><button type="submit" className="of-boton" disabled={busy || newName.trim().length < 2 || !newGoal.trim()}>{busy ? "Creando…" : "Crear y configurar pasos"}</button></div>
        </form>
      </Modal>
    </div>
  );
}
