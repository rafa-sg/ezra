"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  AudioLines, Check, CheckCheck, Captions, FileVideo, Film, FolderOpen, MousePointer2, Pause, Play,
  RectangleVertical, Scissors, SearchCheck, ShieldCheck, ThumbsDown, Upload,
} from "lucide-react";
import "./room-procedure-preview.css";
import "./clips-procedure-preview.css";

/** Demostración en bucle de la granja Clips (datos de ejemplo; no corta ni guarda nada real). */
const stages = [
  ["Subir", "Subes tu video", "Un video largo tuyo (podcast, entrevista, transmisión). Nunca se descargan videos ajenos."],
  ["Permiso", "Confirmo el origen", "Queda registrado si es tuyo o con permiso del autor antes de cortar nada."],
  ["Referencias", "Reviso qué funciona", "De tus «Videos virales»: duración típica, gancho rápido y estilo de títulos. Solo cifras."],
  ["Transcribir", "Transcribo con tiempos", "Cada frase con su segundo exacto para cortar sin dejar palabras a medias."],
  ["Momentos", "Marco los mejores momentos", "Elijo 3 fragmentos que se entienden solos y enganchan en los primeros 3 s."],
  ["Cortar", "Corto y paso a vertical", "Cada momento a 1080×1920 con fondo desenfocado del mismo video."],
  ["Subtítulos", "Gancho y subtítulos", "El gancho arriba los primeros 3 s y subtítulos grandes dentro de la zona segura."],
  ["Revisar", "Apruebas clip por clip", "Apruebas, rechazas o pides cambios en cada clip. Nada sale sin tu visto bueno."],
  ["Guardar", "Clips listos para publicar", "Los aprobados quedan en Guardados con su texto. La demostración vuelve a empezar."],
] as const;
const stageIcons = [Upload, ShieldCheck, SearchCheck, AudioLines, Film, Scissors, Captions, CheckCheck, FolderOpen];
const PASOS = 24;
const momentos = [
  { inicio: 12, ancho: 9, titulo: "El error que casi me cuesta todo", tiempo: "02:31 – 03:05" },
  { inicio: 41, ancho: 12, titulo: "Lo que nadie te dice de empezar", tiempo: "05:12 – 05:58" },
  { inicio: 72, ancho: 8, titulo: "Mi consejo en 30 segundos", tiempo: "09:07 – 09:37" },
];
const frases = ["«…y ahí entendí que el error…»", "«…casi me cuesta todo el proyecto…»", "«…lo que nadie te dice de empezar…»", "«…mi consejo en treinta segundos…»"];

/** Escena del video de ejemplo: dos personas conversando en un set. */
function Escena({ vertical = false }: { vertical?: boolean }) {
  return (
    <span className={`cp-escena ${vertical ? "cp-escena-vertical" : ""}`}>
      <i className="cp-luz" />
      <i className="cp-persona cp-persona-a" />
      <i className="cp-persona cp-persona-b" />
      <i className="cp-mesa" />
    </span>
  );
}

export function ClipsProcedurePreview() {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    if (root.current) observer.observe(root.current);
    const timer = window.setInterval(() => {
      if (playing && visible && !document.hidden && !motion.matches) setFrame((n) => (n + 1) % (stages.length * PASOS));
    }, 160);
    return () => { window.clearInterval(timer); observer.disconnect(); };
  }, [playing]);
  const stage = Math.floor(frame / PASOS);
  const progress = (frame % PASOS) / (PASOS - 1);
  const marcados = stage < 4 ? 0 : stage === 4 ? Math.min(3, Math.floor(progress * 3.6)) : 3;
  const revisados = stage < 7 ? 0 : stage === 7 ? Math.min(3, Math.floor(progress * 3.6)) : 3;
  const subtitulo = "lo que nadie te dice de empezar";
  const escrito = stage === 6 ? subtitulo.slice(0, Math.ceil(progress * subtitulo.length)) : stage > 6 ? subtitulo : "";

  return (
    <div className={`room-procedure clips-procedure rp-stage-${stage} ${playing ? "" : "room-procedure-paused"}`} ref={root} style={{ "--rp-progress": progress } as CSSProperties}>
      <header className="rp-heading">
        <div>
          <span className="rp-eyebrow"><span /> Demostración en bucle · datos de ejemplo</span>
          <h3>Así se cortan tus clips</h3>
        </div>
        <button type="button" className="rp-pause" onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "Pausar" : "Reproducir"}
        </button>
      </header>
      <div className="rp-overall-progress" aria-hidden="true"><i style={{ width: `${(frame / (stages.length * PASOS - 1)) * 100}%` }} /></div>
      <ol className="rp-stages" aria-label="Proceso de la granja Clips">
        {stages.map(([label], i) => {
          const Icono = stageIcons[i];
          return (
            <li key={label}>
              <button type="button" aria-current={stage === i ? "step" : undefined} onClick={() => { setFrame(i * PASOS); setPlaying(false); }}>
                <span>{stage > i ? <Check size={12} /> : <Icono size={12} />}</span>{label}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="rp-studio">
        <aside className="rp-library">
          <div className="rp-panel-label"><FileVideo size={14} /> Tu video <small>12:40</small></div>
          <div className={`cp-fuente ${stage >= 1 ? "cp-fuente-ok" : ""}`}>
            <span className="cp-fuente-mini"><Escena /></span>
            <span><b>podcast-ep-14.mp4</b><small>1920×1080 · 12:40</small></span>
          </div>
          {stage >= 1 && <div className="rp-permission"><CheckCheck size={14} /> Video propio · origen registrado</div>}
          <div className="rp-panel-label cp-lista-titulo"><Scissors size={13} /> Clips <small>{marcados}</small></div>
          <ul className="cp-lista">
            {momentos.slice(0, marcados).map((m, i) => (
              <li key={m.tiempo} className={stage >= 7 && i < revisados ? (i === 2 ? "cp-rechazado" : "cp-aprobado") : ""}>
                <span>{i + 1}</span>
                <div><b>{m.titulo}</b><small>{m.tiempo}</small></div>
                {stage >= 7 && i < revisados && (i === 2 ? <ThumbsDown size={12} /> : <Check size={12} />)}
              </li>
            ))}
            {!marcados && <li className="cp-lista-vacia">Aún sin momentos</li>}
          </ul>
        </aside>

        <div className="rp-desk cp-desk" aria-hidden="true">
          <div className="rp-desk-bar">
            <span>{stage >= 5 ? <RectangleVertical size={12} /> : <Film size={12} />} {stage >= 5 ? "Clip vertical" : "Línea de tiempo"}</span>
            <span>{stage >= 5 ? "1080 × 1920" : "1920 × 1080 · 12:40"}</span>
          </div>

          {stage === 0 && (
            <div className="rp-dropzone cp-dropzone">
              <Upload size={30} />
              <strong>Sube tu video largo</strong>
              <span>Tuyo o con permiso del autor</span>
              <div className="rp-import-progress"><i style={{ width: `${progress * 100}%` }} /></div>
            </div>
          )}

          {stage >= 1 && stage <= 4 && (
            <div className="cp-editor">
              <div className="cp-monitor"><Escena />{stage === 1 && <span className="cp-sello"><ShieldCheck size={14} /> Video propio</span>}</div>
              {stage === 2 && (
                <div className="cp-referencias">
                  <span><b>28–40 s</b>duración típica</span>
                  <span><b>≤ 2 s</b>gancho</span>
                  <span><b>Pregunta</b>estilo de título</span>
                </div>
              )}
              <div className="cp-timeline">
                <div className="cp-onda" />
                {momentos.slice(0, marcados).map((m) => <i key={m.tiempo} className="cp-segmento" style={{ left: `${m.inicio}%`, width: `${m.ancho}%` }} />)}
                <i className="cp-cabezal" style={{ left: `${stage === 3 ? progress * 100 : stage === 4 ? 10 + progress * 70 : 4}%` }} />
              </div>
              {stage === 3 && <div className="rp-caption cp-transcripcion"><AudioLines size={12} /><span>{frases[Math.min(frases.length - 1, Math.floor(progress * frases.length))]}</span></div>}
            </div>
          )}

          {stage >= 5 && stage <= 6 && (
            <div className="cp-vertical-wrap">
              <div className={`cp-horizontal ${stage === 5 ? "cp-recortando" : "cp-oculto"}`}><Escena /><i className="cp-marco" /></div>
              <div className={`cp-vertical ${stage === 5 && progress < 0.45 ? "cp-oculto" : ""}`}>
                <span className="cp-fondo-borroso"><Escena vertical /></span>
                <span className="cp-frente"><Escena /></span>
                {stage === 6 && <b className="cp-gancho">El error que casi me cuesta todo</b>}
                {escrito && <span className="cp-subtitulo">{escrito}{stage === 6 && <i className="rp-caret">|</i>}</span>}
              </div>
            </div>
          )}

          {stage >= 7 && (
            <div className="cp-revision">
              {momentos.map((m, i) => (
                <div key={m.tiempo} className={`cp-mini ${i < revisados ? (i === 2 ? "cp-mini-rechazado" : "cp-mini-aprobado") : ""} ${stage === 8 && i < 2 ? "cp-volando" : ""}`} style={{ animationDelay: `${i * 0.35}s` }}>
                  <span className="cp-fondo-borroso"><Escena vertical /></span>
                  <span className="cp-frente"><Escena /></span>
                  <b>{m.titulo}</b>
                  {i < revisados && <span className="cp-veredicto">{i === 2 ? <><ThumbsDown size={11} /> Pedir cambios</> : <><Check size={11} /> Aprobado</>}</span>}
                </div>
              ))}
            </div>
          )}

          {stage === 4 && <span className="rp-floating-note"><Film size={14} /> {marcados} de 3 momentos marcados</span>}
          {stage > 0 && stage < 8 && <MousePointer2 className="rp-cursor" size={24} />}
        </div>

        <aside className="rp-inspector">
          <span className="rp-eyebrow">PASO {stage + 1} DE {stages.length}</span>
          <h4>{stages[stage][1]}</h4>
          <p>{stages[stage][2]}</p>
          <div className={`rp-folder ${stage === 8 ? "rp-folder-saving" : ""}`}>
            <FolderOpen size={34} />
            <div>
              <strong>Guardados / Clips</strong>
              <small>{stage === 8 && progress > 0.65 ? "2 clips guardados ✓ · ejemplo" : "Aquí llegan los clips aprobados"}</small>
            </div>
            {stage === 8 && progress > 0.65 && <CheckCheck size={18} className="rp-saved-check" />}
            {stage === 8 && <div className="rp-folder-progress"><i style={{ width: `${Math.min(100, progress * 150)}%` }} /></div>}
          </div>
          {stage === 8 && <div className="rp-delivery-files"><span><Film size={12} /> clip-1.mp4</span><span><Film size={12} /> clip-2.mp4</span><span><Captions size={12} /> textos</span></div>}
        </aside>
      </div>
      <footer className="rp-footer">
        <span>Ejemplo visual: no corta ni guarda archivos reales.</span>
        <span>{stage === 8 ? "Guardando y volviendo al inicio…" : "Video → momentos → vertical → revisión → guardado"}</span>
      </footer>
    </div>
  );
}
