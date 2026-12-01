"use client";
import { useState } from "react";
import { visualTemplates, type VisualTemplateKind } from "@/lib/granjas/visual-templates";
import { Modal } from "../ui";
import { AnimationPreview } from "../oficina/pantalla";
import "./template-animations.css";
import { TemplatePreview } from "./template-previews";

const examples = [
  { kind: "post", title: "Posts para redes", detail: "Fuentes, selección de fotos, referencias, diseño y revisión para Instagram, Facebook y WhatsApp." },
  { kind: "clips", title: "Videos y clips", detail: "Selección de video, momentos, cortes, formato vertical y subtítulos." },
  { kind: "virales", title: "Referencias de videos", detail: "Búsqueda, gancho, ritmo, comparación y receta creativa." },
  { kind: "eventos", title: "Eventos", detail: "Búsqueda de fuentes, verificación y selección de eventos." },
] as const;
type Example = typeof examples[number];

export function TemplateAnimations({ onUse, busy, error }: { onUse: (kind: VisualTemplateKind) => Promise<boolean>; busy: boolean; error?: string }) {
  const [selected, setSelected] = useState<Example | null>(null);
  const [playing, setPlaying] = useState(true);
  const [version, setVersion] = useState(0);
  return <section className="template-animations" aria-label="Animaciones de referencia">
    <h2 className="eg-subtitulo">Elige una plantilla</h2>
    <p>Mira el proceso o crea una granja editable con sus funciones preparadas. Nada se ejecuta al crearla.</p>
    <div className="eg-recetas">{examples.map((example) => <article className="eg-receta template-farm-card" key={example.kind}>
      <button type="button" className="template-preview-trigger" aria-label={`Ver animación de ${example.title}`} onClick={() => { setSelected(example); setPlaying(true); setVersion(0); }}><span className={`template-animation-cover template-animation-cover-${example.kind}`} aria-hidden="true"><TemplatePreview kind={example.kind} /></span></button>
      <h3>{example.title}</h3><p>{example.detail}</p><details><summary>Funciones y requisitos</summary><p>{visualTemplates[example.kind].requirement}</p></details>
      <div className="template-farm-actions"><button type="button" className="ep-boton ep-primario" disabled={busy} onClick={() => void onUse(example.kind)}>{busy ? "Creando…" : "Usar plantilla"}</button><button type="button" className="ep-boton ep-texto" onClick={() => { setSelected(example); setPlaying(true); setVersion(0); }}>Ver animación</button></div>
    </article>)}</div>
    <Modal open={selected !== null} onClose={() => setSelected(null)} label={selected?.title ?? "Animación de referencia"} className="template-animation-dialog">
      {selected && <><header><h2>{selected.title}</h2><p>Vista previa animada · datos de ejemplo. Consultarla no crea ni ejecuta una granja.</p><div className="template-animation-controls"><button type="button" className="of-boton" disabled={busy} onClick={() => void onUse(selected.kind).then((ok) => { if (ok) setSelected(null); })}>{busy ? "Creando granja…" : "Crear granja con esta plantilla"}</button><button type="button" className="of-boton" onClick={() => setPlaying(!playing)}>{playing ? "Pausar" : "Reproducir"}</button><button type="button" className="of-boton of-boton-claro" onClick={() => setVersion((value) => value + 1)}>Volver al inicio</button></div>{error && <p role="alert">{error}</p>}</header><div className={playing ? "" : "template-animation-paused"}><AnimationPreview key={`${selected.kind}:${version}`} kind={selected.kind} playing={playing} final={<TemplatePreview kind={selected.kind} size="grande" />} /></div></>}
    </Modal>
  </section>;
}
