"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Check, CheckCheck, Clapperboard, FileText, Film, FolderOpen, ImagePlus, MousePointer2, Pause, Play,
  Radio, ScanSearch, Search, Sparkles, TrendingUp, Wand2,
} from "lucide-react";
import "./room-procedure-preview.css";
import "./radar-procedure-preview.css";

/** Demostración en bucle de «Radar viral y prompts» (datos de ejemplo; no busca ni genera nada real). */
const stages = [
  ["Nicho", "Escribes el nicho", "Solo el nombre: la IA de tu Mac propone palabras clave en español e inglés."],
  ["Rastrear", "Busco en YouTube", "Videos recientes y los más vistos del tema. Solo enlaces y métricas públicas."],
  ["Despegue", "Mido quién despega", "Vistas por hora y cuántas veces supera el promedio de su propio canal."],
  ["Elegir", "Eliges una referencia", "«Crear versión propia» lleva ese video al Laboratorio como molde."],
  ["Analizar", "Desarmo por qué funciona", "Gancho de 0–3 s, conflicto, giro y ritmo. Solo la estructura, nunca su contenido."],
  ["Guion", "Escribo tu historia original", "Mismo tipo de gancho y giro, con personajes y diálogos tuyos."],
  ["Escenas", "Imagen por escena", "Gemini o Astra generan cada toma en vertical; también puedes subir las tuyas."],
  ["Render", "Video vertical con textos", "1080×1920 escena por escena, con el gancho arriba y textos en zona segura."],
  ["Publicar", "A revisión y Guardados", "Pasa por tu revisión en «Versiones propias». Nada se publica sin ti."],
] as const;
const stageIcons = [Wand2, Search, TrendingUp, ScanSearch, Sparkles, FileText, ImagePlus, Clapperboard, FolderOpen];
const PASOS = 24;
const palabras = ["novela de frutas", "frutas drama IA", "fruit drama AI", "fruit love story", "historias de frutas"];
const videos = [
  { titulo: "La fresa que traicionó al plátano 🍓", vistasH: "3.6k/h", despegue: "6.2×", tono: 0 },
  { titulo: "Fruit drama: the mango's secret", vistasH: "2.1k/h", despegue: "3.4×", tono: 1 },
  { titulo: "La piña que volvió por venganza", vistasH: "1.4k/h", despegue: "2.8×", tono: 2 },
  { titulo: "Historias de frutas cap. 12", vistasH: "320/h", despegue: "0.9×", tono: 3 },
];
const analisis = [
  ["Gancho 0–3 s", "Pregunta + traición"],
  ["Conflicto", "Pareja vs. rival"],
  ["Giro", "Antes del segundo 20"],
  ["Ritmo", "Escena cada 3–4 s"],
];
const escenas = ["La fresa esconde un secreto", "El plátano la descubre", "La uva lo cuenta todo", "¿Volverán a hablarse?"];

function Miniatura({ tono = 0 }: { tono?: number }) {
  return <span className={`rd-mini rd-tono-${tono}`}><i className="rd-fruta rd-fruta-a" /><i className="rd-fruta rd-fruta-b" /><Play size={10} className="rd-play" /></span>;
}
function Toma({ n }: { n: number }) {
  return <span className={`rd-toma rd-toma-${n % 4}`}><i className="rd-fruta rd-fruta-a" /><i className="rd-fruta rd-fruta-b" /></span>;
}

export function RadarProcedurePreview() {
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
  const nicho = "Novelas de frutas";
  const nichoEscrito = stage === 0 ? nicho.slice(0, Math.ceil(Math.min(1, progress * 2) * nicho.length)) : nicho;
  const chips = stage === 0 ? Math.max(0, Math.floor((progress - 0.5) * 2 * palabras.length) + 1) : palabras.length;
  const encontrados = stage < 1 ? 0 : stage === 1 ? Math.min(videos.length, Math.floor(progress * 5)) : videos.length;
  const analizados = stage < 4 ? 0 : stage === 4 ? Math.min(4, Math.floor(progress * 5)) : 4;
  const lineas = stage < 5 ? 0 : stage === 5 ? Math.min(4, Math.floor(progress * 5)) : 4;
  const imagenes = stage < 6 ? 0 : stage === 6 ? Math.min(4, Math.floor(progress * 5)) : 4;

  return (
    <div className={`room-procedure radar-procedure rp-stage-${stage} ${playing ? "" : "room-procedure-paused"}`} ref={root} style={{ "--rp-progress": progress } as CSSProperties}>
      <header className="rp-heading">
        <div>
          <span className="rp-eyebrow"><span /> Demostración en bucle · datos de ejemplo</span>
          <h3>Del video que despega a tu versión propia</h3>
        </div>
        <button type="button" className="rp-pause" onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "Pausar" : "Reproducir"}
        </button>
      </header>
      <div className="rp-overall-progress" aria-hidden="true"><i style={{ width: `${(frame / (stages.length * PASOS - 1)) * 100}%` }} /></div>
      <ol className="rp-stages" aria-label="Proceso del Radar viral">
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
          <div className="rp-panel-label"><Radio size={14} /> Tu nicho</div>
          <div className="rd-nicho">{nichoEscrito}{stage === 0 && progress < 0.5 && <i className="rp-caret">|</i>}</div>
          <div className="rd-chips">{palabras.slice(0, chips).map((p) => <span key={p}>{p}</span>)}</div>
          <div className="rp-panel-label rd-detectados"><TrendingUp size={13} /> Detectados <small>{encontrados}</small></div>
          <ul className="rd-lista">
            {videos.slice(0, encontrados).map((v, i) => (
              <li key={v.titulo} className={stage >= 3 && i === 0 ? "rd-elegido" : ""}>
                <Miniatura tono={v.tono} />
                <div><b>{v.titulo}</b><small>{stage >= 2 ? `${v.vistasH} · ${v.despegue}` : "midiendo…"}</small></div>
              </li>
            ))}
            {!encontrados && <li className="rd-vacio">Aún sin videos</li>}
          </ul>
        </aside>

        <div className="rp-desk rd-desk" aria-hidden="true">
          <div className="rp-desk-bar">
            <span>{stage <= 3 ? <><Search size={12} /> YouTube · últimos 7 días</> : stage <= 6 ? <><Sparkles size={12} /> Laboratorio</> : <><Film size={12} /> Render</>}</span>
            <span>{stage <= 3 ? "1 búsqueda · 100 de cuota" : stage <= 6 ? "historia original" : "1080 × 1920"}</span>
          </div>

          {stage === 0 && (
            <div className="rd-sugerir">
              <Wand2 size={26} />
              <strong>{progress < 0.5 ? "Escribe el nombre del nicho" : "Buscando palabras clave…"}</strong>
              <span>La IA las sugiere; tú las editas</span>
              <div className="rp-import-progress"><i style={{ width: `${progress * 100}%` }} /></div>
            </div>
          )}

          {stage >= 1 && stage <= 3 && (
            <div className="rd-resultados">
              {videos.slice(0, encontrados).map((v, i) => (
                <div key={v.titulo} className={`rd-tarjeta ${stage >= 2 && i < 3 ? "rd-despega" : ""} ${stage === 3 && i === 0 ? "rd-tarjeta-elegida" : ""} ${stage === 3 && i > 0 ? "rd-atenuada" : ""}`}>
                  <Miniatura tono={v.tono} />
                  <b>{v.titulo}</b>
                  {stage >= 2 && (
                    <span className="rd-metricas">
                      <span>{v.vistasH}</span>
                      <span className="rd-barra"><i style={{ width: `${Math.min(100, parseFloat(v.despegue) * 15) * (stage === 2 ? progress : 1)}%` }} /></span>
                      <em>{v.despegue}</em>
                    </span>
                  )}
                  {stage === 3 && i === 0 && <span className="rd-boton"><Sparkles size={10} /> Crear versión propia</span>}
                </div>
              ))}
            </div>
          )}

          {stage === 4 && (
            <div className="rd-analisis">
              <div className="rd-referencia"><Miniatura tono={0} /><span><small>Referencia · solo estructura</small><b>{videos[0].titulo}</b></span></div>
              {analisis.slice(0, analizados).map(([k, v]) => <div key={k} className="rd-patron"><span>{k}</span><b>{v}</b></div>)}
            </div>
          )}

          {stage === 5 && (
            <div className="rd-guion">
              <div className="rd-guion-titulo"><FileText size={12} /> «El secreto de la fresa» · 30 s</div>
              {escenas.slice(0, lineas).map((e, i) => <div key={e} className="rd-escena"><span>#{i + 1}</span>{e}</div>)}
              {lineas < 4 && <div className="rd-escena rd-escribiendo"><span>#{lineas + 1}</span><i className="rp-caret">|</i></div>}
            </div>
          )}

          {stage === 6 && (
            <div className="rd-tomas">
              {escenas.map((e, i) => (
                <div key={e} className={`rd-toma-celda ${i < imagenes ? "rd-lista-toma" : ""}`}>
                  {i < imagenes ? <Toma n={i} /> : <span className="rd-toma-vacia"><ImagePlus size={14} /></span>}
                  <small>Escena {i + 1}</small>
                </div>
              ))}
            </div>
          )}

          {stage >= 7 && (
            <div className={`rd-vertical ${stage === 8 ? "rd-enviando" : ""}`}>
              <Toma n={Math.min(3, Math.floor(progress * 4))} />
              <b className="rd-gancho">Nadie en el frutero sabía lo que la fresa escondía</b>
              <span className="rd-texto">{escenas[Math.min(3, Math.floor(progress * 4))]}</span>
              {stage === 8 && progress > 0.3 && <span className="rd-aprobado"><CheckCheck size={12} /> Aprobado</span>}
            </div>
          )}

          {stage === 2 && <span className="rp-floating-note"><TrendingUp size={14} /> 3 despegan sobre el promedio de su canal</span>}
          {stage > 0 && stage < 8 && <MousePointer2 className="rp-cursor" size={24} />}
        </div>

        <aside className="rp-inspector">
          <span className="rp-eyebrow">PASO {stage + 1} DE {stages.length}</span>
          <h4>{stages[stage][1]}</h4>
          <p>{stages[stage][2]}</p>
          <div className={`rp-folder ${stage === 8 ? "rp-folder-saving" : ""}`}>
            <FolderOpen size={34} />
            <div>
              <strong>Versiones propias</strong>
              <small>{stage === 8 && progress > 0.65 ? "Video aprobado ✓ · ejemplo" : "Aquí llega tu video para revisar y publicar"}</small>
            </div>
            {stage === 8 && progress > 0.65 && <CheckCheck size={18} className="rp-saved-check" />}
            {stage === 8 && <div className="rp-folder-progress"><i style={{ width: `${Math.min(100, progress * 150)}%` }} /></div>}
          </div>
          {stage === 8 && <div className="rp-delivery-files"><span><Film size={12} /> video.mp4</span><span><FileText size={12} /> texto</span><span><Sparkles size={12} /> prompt v2</span></div>}
        </aside>
      </div>
      <footer className="rp-footer">
        <span>Ejemplo visual: no busca, genera ni publica nada real.</span>
        <span>{stage === 8 ? "Enviando y volviendo al inicio…" : "Nicho → despegue → molde → historia propia → revisión"}</span>
      </footer>
    </div>
  );
}
