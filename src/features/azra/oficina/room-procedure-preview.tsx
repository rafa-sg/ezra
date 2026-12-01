"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check, CheckCheck, Crop, FolderOpen, Image, MousePointer2, Pause, Play, Sparkles, Type, Images, ShieldCheck, Palette, SearchCheck, FileText, Link as LinkIcon } from "lucide-react";
import "./room-procedure-preview.css";
const stages = [
  ["Reunir", "Abro tu biblioteca", "Reúno fotos, afiches y posts anteriores en un mismo lugar."],
  ["Elegir", "Elijo y valido la foto", "Comparo las imágenes y confirmo el material con permiso de uso."],
  ["Referencias", "Defino la composición", "Comparo tres estilos antes de trabajar el encuadre y el texto."],
  ["Recortar", "Ajusto el encuadre", "Centro el paisaje y recorto la imagen al formato vertical 4:5."],
  ["Escribir", "Escribo título y marca", "Un titular breve, tu marca y un texto que acompañe la imagen."],
  ["Revisar", "Reviso el primer diseño", "Compruebo la foto, el texto y las zonas seguras antes de aprobar."],
  ["Mejorar", "Aplico una corrección", "El título tapaba el paisaje: lo muevo arriba y mejoro el contraste."],
  ["Aprobar", "Apruebas esta versión", "El diseño corregido queda listo para preparar la entrega."],
  ["Guardar", "Lo envío a Guardados", "Imagen, texto y fuentes quedan juntos. La demostración vuelve a empezar."],
];
const stageIcons = [Images, ShieldCheck, Palette, Crop, Type, SearchCheck, Sparkles, CheckCheck, FolderOpen];
const titles = ["Lago al atardecer", "Calles de colores", "Muelle", "Volcán", "Afiche", "Post anterior"];
function Landscape({ variant = 0 }: { variant?: number }) { return <span className={`rp-landscape rp-landscape-${variant}`}><i className="rp-sun" /><i className="rp-mountain" /><i className="rp-water" /><i className="rp-shore" /></span>; }
export function RoomProcedurePreview() {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    if (root.current) observer.observe(root.current);
    const timer = window.setInterval(() => { if (playing && visible && !document.hidden && !motion.matches) setFrame((n) => (n + 1) % (stages.length * 24)); }, 160);
    return () => { window.clearInterval(timer); observer.disconnect(); };
  }, [playing]);
  const stage = Math.floor(frame / 24);
  const progress = (frame % 24) / 23;
  const title = "Escápate a Suchitoto";
  const written = stage === 4 ? title.slice(0, Math.ceil(progress * title.length)) : stage > 4 ? title : "";
  return <div className={`room-procedure rp-stage-${stage} ${playing ? "" : "room-procedure-paused"}`} ref={root} style={{ "--rp-progress": progress } as CSSProperties}>
    <header className="rp-heading"><div><span className="rp-eyebrow"><span /> Demostración en bucle · datos de ejemplo</span><h3>Así se construye tu próximo post</h3></div><button type="button" className="rp-pause" onClick={() => setPlaying(!playing)}>{playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "Pausar" : "Reproducir"}</button></header>
    <div className="rp-overall-progress" aria-hidden="true"><i style={{ width: `${frame / (stages.length * 24 - 1) * 100}%` }} /></div>
    <ol className="rp-stages" aria-label="Proceso de creación del post">{stages.map(([label], i) => { const StageIcon = stageIcons[i]; return <li key={label}><button type="button" aria-current={stage === i ? "step" : undefined} onClick={() => { setFrame(i * 24); setPlaying(false); }}><span>{stage > i ? <Check size={12} /> : <StageIcon size={12} />}</span>{label}</button></li>; })}</ol>
    <div className="rp-studio">
      {stage === 8 && <div className="rp-delivery-flight" aria-hidden="true"><Landscape /><CheckCheck size={16} /></div>}
      <aside className="rp-library"><div className="rp-panel-label"><Image size={14} /> Tu biblioteca <small>6</small></div><div className="rp-photos">{titles.map((name, i) => <div key={name} className={`rp-photo ${stage >= 1 && i === 0 ? "rp-selected" : ""}`}><Landscape variant={i} /><small>{name}</small>{stage >= 1 && i === 0 && <span className="rp-photo-check"><Check size={12} /></span>}</div>)}</div><div className="rp-permission"><CheckCheck size={14} /> Fotos propias o autorizadas</div><div className="rp-destinations">Instagram · Facebook · WhatsApp</div></aside>
      <div className="rp-desk" aria-hidden="true"><div className="rp-desk-bar"><span><Crop size={12} /> Lienzo de diseño</span><span>1080 × 1350</span></div>
        {stage === 0 ? <div className="rp-dropzone"><Image size={34} /><strong>Tu post empieza con una foto</strong><span>Biblioteca → lienzo</span><div className="rp-import-progress"><i style={{ width: `${progress * 100}%` }} /></div></div> : <div className={`rp-canvas ${stage >= 3 ? "rp-cropped" : ""} ${stage >= 6 ? "rp-corrected" : ""}`}><Landscape />{stage === 3 && <div className="rp-crop-grid"><i /><i /><i /><i /><Crop size={20} /></div>}{written && <div className="rp-post-title"><small>FIN DE SEMANA EN</small><strong>{written}{stage === 4 && <b className="rp-caret">|</b>}</strong></div>}{stage >= 4 && progress > .6 || stage > 4 ? <span className="rp-brand">@tu.marca</span> : null}{stage === 5 && <span className="rp-annotation">El título tapa el paisaje</span>}{stage >= 7 && <span className="rp-approved"><CheckCheck size={16} /> Versión aprobada</span>}</div>}
        {stage === 2 && <div className="rp-styles">{["Foto", "Guía", "Anuncio"].map((name, i) => <span key={name} className={i === 0 ? "rp-style-selected" : ""}><Landscape variant={i} /><b>{name}</b></span>)}</div>}
        {stage === 1 && <span className="rp-floating-note"><Check size={14} /> Foto elegida y validada</span>}
        {stage === 6 && <span className="rp-floating-note"><Sparkles size={14} /> Ajustando título y contraste</span>}
        {stage >= 4 && <div className="rp-caption"><Type size={12} /><span>{stage === 4 ? "Escribiendo el texto…" : "Un fin de semana entre lago, arte y calles llenas de color."}</span></div>}
        {stage > 0 && stage < 8 && <MousePointer2 className="rp-cursor" size={24} />}

      </div>
      <aside className="rp-inspector"><span className="rp-eyebrow">PASO {stage + 1} DE {stages.length}</span><h4>{stages[stage][1]}</h4><p>{stages[stage][2]}</p><ul className="rp-checklist">{["Foto y permiso", "Encuadre y título", "Texto y marca", "Tu aprobación"].map((label, i) => <li key={label} className={stage >= [1, 6, 6, 7][i] ? "rp-done" : ""}><Check size={13} />{label}</li>)}</ul><div className={`rp-folder ${stage === 8 ? "rp-folder-saving" : ""}`}><FolderOpen size={34} /><div><strong>Guardados / Posts</strong><small>{stage === 8 && progress > .65 ? "Post guardado ✓ · ejemplo" : "Aquí llega la entrega aprobada"}</small></div>{stage === 8 && progress > .65 && <CheckCheck size={18} className="rp-saved-check" />}{stage === 8 && <div className="rp-folder-progress"><i style={{ width: `${Math.min(100, progress * 150)}%` }} /></div>}</div>{stage === 8 && <div className="rp-delivery-files"><span><Image size={12} /> post.png</span><span><FileText size={12} /> texto.txt</span><span><LinkIcon size={12} /> fuentes</span></div>}</aside>
    </div><footer className="rp-footer"><span>Ejemplo visual: no genera ni guarda archivos reales.</span><span>{stage === 8 ? "Guardando y volviendo al inicio…" : "Fotos → diseño → revisión → guardado"}</span></footer>
  </div>;
}
