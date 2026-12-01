"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  CalendarCheck, CalendarDays, Check, CheckCheck, Copy, FileText, Globe, Image, Inbox, MapPin,
  MousePointer2, Pause, Play, Search, Send, ShieldCheck, Ticket,
} from "lucide-react";
import "./room-procedure-preview.css";
import "./eventos-procedure-preview.css";

/** Demostración en bucle de «Eventos de El Salvador» (datos de ejemplo; no busca ni publica nada real). */
const stages = [
  ["Fuentes", "Abro las fuentes oficiales", "Agendas de cultura, alcaldías y boleterías. Solo páginas oficiales del evento."],
  ["Cazar", "Cazo eventos de 45 días", "Conciertos, festivales, ferias, fiestas patronales, deportes y gastronomía."],
  ["Verificar", "Verifico fecha, lugar y fuente", "Cada dato se contrasta con la página oficial; lo dudoso queda «por confirmar»."],
  ["Depurar", "Quito repetidos y vencidos", "Un mismo evento en dos fuentes se une; lo que ya pasó no entra."],
  ["Imagen", "Busco la imagen oficial", "El afiche de la ficha oficial, con su permiso. Nunca de redes sociales."],
  ["Ficha", "Armo la ficha del evento", "Título, fecha, hora, lugar, municipio, departamento y categoría."],
  ["Revisar", "Revisas hechos y derechos", "Confirmas datos, imagen y marca. Sin tu aprobación no avanza."],
  ["Proponer", "Lo propongo a Spotmi", "Llega a Spotmi como propuesta pendiente; publicar sigue siendo tu decisión."],
  ["Bandeja", "Queda en tu bandeja", "Eventos aprobados listos para el calendario y el post. Vuelve a empezar."],
] as const;
const stageIcons = [Globe, Search, ShieldCheck, Copy, Image, FileText, CheckCheck, Send, Inbox];
const PASOS = 24;
const fuentes = ["cultura.gob.sv", "Alcaldía de San Salvador", "Teatro Nacional", "Boletería oficial"];
const eventos = [
  { titulo: "Concierto en el Teatro Nacional", fecha: "13 dic", lugar: "San Salvador", cat: "Música", tono: 0 },
  { titulo: "Fiestas patronales de Suchitoto", fecha: "8 dic", lugar: "Cuscatlán", cat: "Fiesta", tono: 1 },
  { titulo: "Festival gastronómico de Juayúa", fecha: "Fines de semana", lugar: "Sonsonate", cat: "Gastronomía", tono: 2 },
  { titulo: "Concierto Teatro Nacional (repetido)", fecha: "13 dic", lugar: "San Salvador", cat: "Música", tono: 0 },
];

function Afiche({ tono = 0 }: { tono?: number }) {
  return <span className={`ev-afiche ev-tono-${tono}`}><i className="ev-sol" /><i className="ev-escenario" /><i className="ev-luces" /></span>;
}

export function EventosProcedurePreview() {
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
  const leidas = stage === 0 ? Math.min(fuentes.length, Math.floor(progress * 5)) : fuentes.length;
  const cazados = stage < 1 ? 0 : stage === 1 ? Math.min(4, Math.floor(progress * 5)) : 4;
  const verificados = stage < 2 ? 0 : stage === 2 ? Math.min(3, Math.floor(progress * 4)) : 3;
  const enLista = stage >= 3 ? eventos.slice(0, 3) : eventos.slice(0, cazados);
  const comprobaciones = stage < 6 ? 0 : stage === 6 ? Math.min(3, Math.floor(progress * 4)) : 3;

  return (
    <div className={`room-procedure eventos-procedure rp-stage-${stage} ${playing ? "" : "room-procedure-paused"}`} ref={root} style={{ "--rp-progress": progress } as CSSProperties}>
      <header className="rp-heading">
        <div>
          <span className="rp-eyebrow"><span /> Demostración en bucle · datos de ejemplo</span>
          <h3>Así se encuentra y verifica cada evento</h3>
        </div>
        <button type="button" className="rp-pause" onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "Pausar" : "Reproducir"}
        </button>
      </header>
      <div className="rp-overall-progress" aria-hidden="true"><i style={{ width: `${(frame / (stages.length * PASOS - 1)) * 100}%` }} /></div>
      <ol className="rp-stages" aria-label="Proceso de Eventos de El Salvador">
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
          <div className="rp-panel-label"><Globe size={14} /> Fuentes oficiales</div>
          <ul className="ev-fuentes">
            {fuentes.map((f, i) => <li key={f} className={i < leidas ? "ev-leida" : ""}>{i < leidas ? <Check size={11} /> : <Globe size={11} />}{f}</li>)}
          </ul>
          <div className="rp-panel-label ev-encontrados"><Ticket size={13} /> Encontrados <small>{enLista.length}</small></div>
          <ul className="ev-lista">
            {enLista.map((e, i) => (
              <li key={e.titulo} className={stage >= 2 && i < verificados ? "ev-ok" : ""}>
                <span className="ev-dia">{e.fecha.split(" ")[0]}</span>
                <div><b>{e.titulo}</b><small>{e.lugar}</small></div>
                {stage >= 2 && i < verificados && <Check size={11} />}
              </li>
            ))}
            {!enLista.length && <li className="ev-vacio">Aún sin eventos</li>}
          </ul>
        </aside>

        <div className="rp-desk ev-desk" aria-hidden="true">
          <div className="rp-desk-bar">
            <span>{stage <= 3 ? <><Search size={12} /> Próximos 45 días</> : <><FileText size={12} /> Ficha del evento</>}</span>
            <span>{stage <= 3 ? "El Salvador" : "Concierto · 13 dic"}</span>
          </div>

          {stage === 0 && (
            <div className="ev-navegador">
              <div className="ev-url"><Globe size={10} /> {fuentes[Math.min(fuentes.length - 1, leidas)]}</div>
              <div className="ev-pagina"><i /><i /><i className="ev-corta" /><i /><i className="ev-corta" /></div>
              <div className="rp-import-progress"><i style={{ width: `${progress * 100}%` }} /></div>
            </div>
          )}

          {stage >= 1 && stage <= 3 && (
            <div className="ev-tablero">
              {eventos.slice(0, stage === 1 ? cazados : 4).map((e, i) => {
                const verificado = stage >= 2 && i < verificados;
                const repetido = i === 3;
                return (
                  <div key={e.titulo} className={`ev-boleto ${verificado ? "ev-boleto-ok" : ""} ${repetido && stage === 3 ? "ev-boleto-fuera" : ""} ${repetido && stage === 2 ? "ev-boleto-duda" : ""}`}>
                    <span className="ev-boleto-fecha"><CalendarDays size={10} /> {e.fecha}</span>
                    <b>{e.titulo}</b>
                    <span className="ev-boleto-lugar"><MapPin size={9} /> {e.lugar}</span>
                    {verificado && <span className="ev-sellos"><em>fecha ✓</em><em>lugar ✓</em><em>fuente ✓</em></span>}
                    {repetido && stage === 2 && <span className="ev-sellos ev-sellos-duda"><em>mismo evento</em></span>}
                    {repetido && stage === 3 && <span className="ev-tachon">Duplicado · se une</span>}
                  </div>
                );
              })}
            </div>
          )}

          {stage >= 4 && stage <= 7 && (
            <div className={`ev-ficha ${stage === 7 ? "ev-ficha-enviando" : ""}`}>
              <div className="ev-ficha-imagen">
                {stage === 4 && progress < 0.4 ? <span className="ev-buscando"><Search size={16} /> Buscando afiche…</span> : <Afiche tono={0} />}
                {(stage > 4 || progress >= 0.4) && <span className="ev-permiso"><ShieldCheck size={10} /> Afiche oficial</span>}
              </div>
              <div className="ev-ficha-datos">
                <b>Concierto en el Teatro Nacional</b>
                {stage >= 5 && (
                  <dl>
                    <div><dt>Fecha</dt><dd>sáb 13 dic · 7:00 p. m.</dd></div>
                    <div><dt>Lugar</dt><dd>Teatro Nacional</dd></div>
                    <div><dt>Municipio</dt><dd>San Salvador Centro</dd></div>
                    <div><dt>Categoría</dt><dd>Música</dd></div>
                  </dl>
                )}
                {stage >= 6 && (
                  <div className="ev-checks">
                    {["Hechos", "Derechos", "Marca"].map((c, i) => <span key={c} className={i < comprobaciones ? "ev-check-ok" : ""}><Check size={10} />{c}</span>)}
                  </div>
                )}
                {stage === 7 && <span className="ev-propuesta"><Send size={10} /> Propuesta enviada a Spotmi</span>}
              </div>
            </div>
          )}

          {stage === 8 && (
            <div className="ev-calendario">
              {["8", "13", "14", "20", "21"].map((d, i) => (
                <span key={d} className={i === 1 ? "ev-dia-nuevo" : i === 0 || i === 2 ? "ev-dia-con" : ""}><small>dic</small>{d}</span>
              ))}
            </div>
          )}

          {stage === 2 && <span className="rp-floating-note"><ShieldCheck size={14} /> {verificados} de 3 verificados con la fuente</span>}
          {stage > 0 && stage < 8 && <MousePointer2 className="rp-cursor" size={24} />}
        </div>

        <aside className="rp-inspector">
          <span className="rp-eyebrow">PASO {stage + 1} DE {stages.length}</span>
          <h4>{stages[stage][1]}</h4>
          <p>{stages[stage][2]}</p>
          <div className={`rp-folder ${stage === 8 ? "rp-folder-saving" : ""}`}>
            <Inbox size={34} />
            <div>
              <strong>Bandeja de eventos</strong>
              <small>{stage === 8 && progress > 0.5 ? "3 eventos aprobados ✓ · ejemplo" : "Aquí llegan los eventos verificados"}</small>
            </div>
            {stage === 8 && progress > 0.5 && <CheckCheck size={18} className="rp-saved-check" />}
            {stage === 8 && <div className="rp-folder-progress"><i style={{ width: `${Math.min(100, progress * 150)}%` }} /></div>}
          </div>
          {stage === 8 && <div className="rp-delivery-files"><span><CalendarCheck size={12} /> calendario</span><span><Image size={12} /> afiche</span><span><Send size={12} /> Spotmi</span></div>}
        </aside>
      </div>
      <footer className="rp-footer">
        <span>Ejemplo visual: no busca ni publica nada real.</span>
        <span>{stage === 8 ? "Guardando y volviendo al inicio…" : "Fuentes → verificación → ficha → revisión → Spotmi"}</span>
      </footer>
    </div>
  );
}
