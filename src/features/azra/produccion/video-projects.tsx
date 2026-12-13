"use client";
import { useEffect, useState } from "react";
import { pedir } from "../granjas/cliente";
import { productionBrief, type ProjectLibrary, type VideoProject, type VideoProjectDraft } from "@/lib/radar/project-model";
export function VideoProjects({ instructions, referenceUrl, photoIds, draft, projectId, disabled, onOpen, onSaved }: { instructions: string; referenceUrl?:string; photoIds:string[]; draft: VideoProjectDraft | null; projectId: string | null; disabled: boolean; onOpen: (project: VideoProject) => void; onSaved: (id: string) => void }) {
  const [library, setLibrary] = useState<ProjectLibrary | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => { const controller = new AbortController(); pedir<ProjectLibrary>("/api/radar/proyectos", undefined, { signal: controller.signal }).then(setLibrary).catch((e) => { if (!controller.signal.aborted) setMessage((e as Error).message); }); return () => controller.abort(); }, [retry]);
  async function save(copy = false) {
    if (!draft || !library) return;
    setBusy(true); setMessage("");
    try { const result = await pedir<ProjectLibrary & { project: VideoProject }>("/api/radar/proyectos", { revision: library.revision, id: copy ? undefined : projectId ?? undefined, draft }); setLibrary(result); onSaved(result.project.id); setMessage("Proyecto guardado: guion, personaje y medios por escena. Los cambios posteriores requieren guardar de nuevo."); }
    catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  function download() {
    const brief = draft ? [productionBrief(draft), referenceUrl].filter(Boolean).join("\n\n") : instructions;
    const url = URL.createObjectURL(new Blob([brief], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "plan-de-produccion.md"; link.click(); URL.revokeObjectURL(url);
  }
  return <section className="ez-lab-panel ez-video-projects" aria-label="Proyectos de video"><h2>Proyectos de video</h2><p>Guarda el guion, el personaje y los archivos de cada escena para continuar después. El plan exportado sirve para generar los clips en otra herramienta y subirlos a sus escenas.</p>
    <p><a className="ep-boton" href="/plantillas/postal-animada.html" target="_blank" rel="noreferrer noopener">Abrir plantilla de animación ilustrada</a></p>
    <div className="ez-lab-actions-bar"><button type="button" className="ep-boton" disabled={disabled || busy || !draft || !library} onClick={() => void save()}>{projectId ? "Guardar cambios del proyecto" : "Guardar como proyecto"}</button>{projectId && <button type="button" className="ep-boton" disabled={disabled || busy || !draft || !library} onClick={() => void save(true)}>Guardar una copia</button>}<button type="button" className="ep-boton" disabled={disabled} onClick={download}>Exportar instrucciones para ChatGPT o Claude</button><button type="button" className="ep-boton" disabled={busy} onClick={() => setRetry((n) => n + 1)}>Actualizar lista</button></div>
    <p>Abre el archivo de instrucciones en tu chat y adjunta las referencias que necesites.</p>
    {Array.from(new Set([...photoIds,...(draft?.sceneMedia ?? []).flatMap(m=>m ? [m.id] : [])])).map(id =>
      <a key={id} className="ep-boton" href={`/api/granjas/medios/${id}?descargar=${id}`}>Descargar {photoIds.includes(id) ? "foto de identidad" : "medio de escena"} · {id.slice(0,8)}</a>)}
    {message && <p role="status">{message}</p>}
    {library?.projects.length === 0 && <p>Aún no tienes proyectos guardados. Genera un guion y guarda el primero.</p>}
    <ul>{library?.projects.map((project) => <li key={project.id}><button type="button" className="ep-boton" disabled={disabled || busy} onClick={() => { if (draft && !window.confirm("Abrir este proyecto reemplazará el trabajo que tienes en pantalla. Guarda tus cambios antes de continuar. ¿Abrir?")) return; onOpen(project); setMessage("Proyecto abierto. Revisa sus referencias antes de generar."); }}>{project.title} · {project.script.escenas.length} escenas{project.id === projectId ? " · Abierto" : ""}</button></li>)}</ul>
  </section>;
}
