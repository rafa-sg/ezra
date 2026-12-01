"use client";
import { useState } from "react";
import type { Granja } from "@/lib/granjas/modelo";
import { initialClipSetup, clipSetupSchema, prepareClipSetup } from "@/lib/granjas/clip-setup";
import type { AccionesPaso } from "./inspector";
import type { Resumen } from "./cliente";
import "./clip-setup.css";
export function ClipSetupPanel({ farm, summary, disabled, onSave, onUpload }: { farm: Granja; summary: Resumen; disabled: boolean; onSave: (patch: ReturnType<typeof prepareClipSetup>) => Promise<boolean>; onUpload: AccionesPaso["subir"] }) {
  const [draft, setDraft] = useState(() => initialClipSetup(farm));
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [permission, setPermission] = useState<"propio" | "autorizado">("propio");
  const [author, setAuthor] = useState(""); const [proof, setProof] = useState("");
  const [uploading, setUploading] = useState(false);
  if (!draft) return <p className="ep-nota">Tu flujo tiene pasos personalizados. Abre Configuración avanzada para elegir el material y la referencia sin alterar tus conexiones.</p>;
  const current = draft;
  const media = summary.medios.filter((m) => m.mime.startsWith("video/") && m.origen !== "render");
  const references = summary.encargos.filter((e) => e.agente === "virales" && e.estado === "aprobado");
  async function upload() {
    if (!file) return; setUploading(true); setMessage("");
    try {
      const p = { tipo: permission, autor: permission === "propio" ? "Propietario" : author.trim(), constancia: permission === "propio" ? "Material propio declarado al subir." : proof.trim() };
      const result = await onUpload(file, permission === "propio" ? "Video propio" : `Autorizado por ${author.trim()}: ${proof.trim()}`, false, p);
      if (result) { setDraft((d) => d ? { ...d, mediaIds: [...new Set([...d.mediaIds, result.id])].slice(0, 20) } : d); setFile(null); setMessage("Video subido y seleccionado. Guarda los ajustes para vincularlo a la granja."); }
    } catch (e) { setMessage((e as Error).message); } finally { setUploading(false); }
  }
  return <section className="clip-setup-panel" aria-label="Personalizar clips"><header><h2>Personaliza tus clips</h2><p>Elige material y referencia, define el resultado y guarda. Estas opciones actualizan los pasos reales de tu granja.</p></header>
    <fieldset disabled={disabled || uploading}><div className="cs-grid">
      <section><h3>1. Tu video</h3><p>Selecciona material propio o con permiso.</p><div className="cs-media-list">{media.map((m) => <label key={m.id} className="cs-check"><input type="checkbox" checked={current.mediaIds.includes(m.id)} disabled={!m.permiso && !current.mediaIds.includes(m.id)} onChange={(e) => setDraft({ ...current, mediaIds: e.target.checked ? [...current.mediaIds, m.id].slice(0, 20) : current.mediaIds.filter((id) => id !== m.id) })} /><span>{m.nombre}<small>{m.duracion ? `${Math.round(m.duracion)} s · ` : ""}{m.permiso ? "Origen declarado" : "Falta declarar permiso"}</small></span></label>)}</div>{!media.length && <p>No hay videos disponibles. Sube uno para empezar.</p>}
      {current.mediaIds[0] && <div className="cs-video-preview"><video controls muted playsInline preload="metadata" src={`/api/granjas/medios/${current.mediaIds[0]}`} /><small>Vista del material original</small></div>}
      <details><summary>Subir un video</summary><label>Archivo<input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label><label>Origen<select value={permission} onChange={(e) => setPermission(e.target.value as typeof permission)}><option value="propio">Video mío</option><option value="autorizado">Tengo permiso del autor</option></select></label>{permission === "autorizado" && <><label>Autor<input maxLength={200} value={author} onChange={(e) => setAuthor(e.target.value)} /></label><label>Constancia de permiso<textarea maxLength={500} value={proof} onChange={(e) => setProof(e.target.value)} /></label></>}<button type="button" className="ep-boton" disabled={!file || (permission === "autorizado" && (!author.trim() || !proof.trim()))} onClick={() => void upload()}>{uploading ? "Subiendo…" : "Subir y seleccionar"}</button></details></section>
      <section><h3>2. Referencia</h3><label>Informe de Videos virales aprobado<select value={current.referenceId ?? ""} onChange={(e) => setDraft({ ...current, referenceId: e.target.value || null })}><option value="">Elegir referencia</option>{references.map((r) => <option value={r.id} key={r.id}>{r.titulo} · v{r.version}</option>)}</select></label>{!references.length && <p>Prepara y aprueba un encargo de Videos virales en Encargos. Aquí se usa su análisis; no se descarga el video ajeno.</p>}<label>Estilo y criterios<textarea rows={4} maxLength={8000} value={current.instructions} onChange={(e) => setDraft({ ...current, instructions: e.target.value })} placeholder="Por ejemplo: empieza con la reacción más fuerte y conserva las frases completas." /></label></section>
      <section><h3>3. Resultado</h3><div className="cs-pair">{([ ["minimo", "Mínimo de clips", 1, 8], ["maximo", "Máximo de clips", 1, 8], ["segundosMin", "Duración mínima (s)", 5, 60], ["segundosMax", "Duración máxima (s)", 10, 90] ] as const).map(([key, label, min, max]) => <label key={key}>{label}<input type="number" min={min} max={max} value={current[key]} onChange={(e) => setDraft({ ...current, [key]: Number(e.target.value) })} /></label>)}</div><p>Salida vertical 9:16. Gancho y subtítulos según los momentos propuestos. El análisis necesita Gemini disponible y el montaje requiere FFmpeg.</p><div className="cs-review"><strong>4. Tu revisión</strong><p>{farm.grafo.nodos.some((n) => n.tipo === "revision") ? "La plantilla conserva la revisión: apruebas, rechazas o pides cambios a cada clip." : "Este flujo no tiene paso de revisión. Agrégalo en Configuración avanzada antes de usarlo."}</p></div></section>
    </div><div className="cs-actions"><button type="button" className="ep-boton ep-primario" onClick={async () => { const parsed = clipSetupSchema.safeParse(current); if (!parsed.success) { setMessage(parsed.error.issues[0].code === "custom" ? parsed.error.issues[0].message : "Revisa las cantidades, las duraciones y los campos del formulario."); return; } try { setMessage(""); if (await onSave(prepareClipSetup(farm, parsed.data))) setMessage("Ajustes guardados."); } catch (e) { setMessage((e as Error).message); } }}>Guardar ajustes</button><span>{!current.mediaIds.length ? "Falta seleccionar material. " : ""}{!current.referenceId ? "Falta elegir una referencia." : ""} Guardar no inicia la ejecución.</span></div></fieldset>{message && <p role="status">{message}</p>}
  </section>;
}
