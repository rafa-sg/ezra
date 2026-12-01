"use client";
import type { CSSProperties } from "react";
import { Bookmark, Clock, Heart, MapPin, MessageCircle, Play, Send, Ticket } from "lucide-react";
import { marcasRetencion } from "../oficina/pantalla";
import "./template-previews.css";

/**
 * Resultados terminados de ejemplo para la galería de plantillas. Son decorativos
 * (aria-hidden): cuentas, lugares y cifras son ficticios y las «fotos» son CSS.
 * La misma pieza se usa como miniatura de la tarjeta y, en grande, como paso
 * final («Entrega») de la animación.
 */
export type PreviewKind = "post" | "clips" | "virales" | "eventos";
type Size = "mini" | "grande";
type Escena = "lago" | "calle" | "muelle" | "volcan";

function Foto({ escena }: { escena: Escena }) {
  return (
    <span className={`tp-foto tp-foto-${escena}`}>
      <span className="tp-capa tp-capa-1" />
      <span className="tp-capa tp-capa-2" />
      <span className="tp-capa tp-capa-3" />
      <span className="tp-capa tp-capa-4" />
      <span className="tp-capa tp-capa-5" />
    </span>
  );
}

export function PreviewPost({ size = "mini" }: { size?: Size }) {
  return (
    <span className={`tp tp-post tp-${size}`} aria-hidden="true">
      <span className="tp-ig-cabecera">
        <span className="tp-avatar">e</span>
        <span className="tp-cuenta">
          escapadas.demo
          <span className="tp-lugar">Suchitoto, Cuscatlán</span>
        </span>
        <span className="tp-mas">···</span>
      </span>
      <span className="tp-ig-foto">
        <Foto escena="lago" />
        <span className="tp-sombra" />
        <span className="tp-marca">
          escapadas<span>.demo</span>
        </span>
        <span className="tp-titular">
          <span className="tp-antetitulo">Fin de semana en</span>
          <span className="tp-titulo">Suchitoto</span>
          <span className="tp-subtitulo">Lago, arte y calles empedradas</span>
        </span>
        <span className="tp-cta">Reserva hoy</span>
      </span>
      <span className="tp-ig-acciones">
        <Heart className="tp-icono tp-like" />
        <MessageCircle className="tp-icono" />
        <Send className="tp-icono" />
        <Bookmark className="tp-icono tp-guardar" />
      </span>
      <span className="tp-ig-likes">1,248 Me gusta</span>
      <span className="tp-ig-texto">
        <span className="tp-negrita">escapadas.demo</span> Dos días entre lago, galerías y café colonial. Te armamos el plan completo con
        hospedaje y recorrido.
      </span>
    </span>
  );
}

const clips: { escena: Escena; antes: string; resalta: string; dur: string; p: number; d: number }[] = [
  { escena: "lago", antes: "Así se ve desde", resalta: "arriba", dur: "0:15", p: 38, d: 1.5 },
  { escena: "calle", antes: "Calles de", resalta: "colores", dur: "0:22", p: 64, d: 2.2 },
  { escena: "muelle", antes: "El mejor", resalta: "atardecer", dur: "0:30", p: 82, d: 3 },
];
const tramos: [number, number][] = [[8, 22], [39, 55], [70, 90]];

export function PreviewClips({ size = "mini" }: { size?: Size }) {
  return (
    <span className={`tp tp-clips tp-${size}`} aria-hidden="true">
      <span className="tp-clips-fila">
        {clips.map((c, i) => (
          <span key={c.dur} className="tp-clip" style={{ "--p": `${c.p}%`, "--d": `${c.d}s`, "--n": i } as CSSProperties}>
            <Foto escena={c.escena} />
            <span className="tp-clip-dur">{c.dur}</span>
            <span className="tp-clip-sub">
              {c.antes} <span className="tp-clip-resalta">{c.resalta}</span>
            </span>
            <span className="tp-progreso">
              <span />
            </span>
          </span>
        ))}
      </span>
      <span className="tp-linea">
        <span className="tp-linea-ondas">
          {Array.from({ length: 46 }, (_, i) => (
            <span key={i} style={{ height: `${28 + Math.round(Math.abs(Math.sin(i * 1.7) * 40 + Math.sin(i * 0.4) * 24))}%` }} />
          ))}
        </span>
        {tramos.map(([a, b], i) => (
          <span key={a} className="tp-tramo" style={{ left: `${a}%`, width: `${b - a}%` }}>
            {i + 1}
          </span>
        ))}
        <span className="tp-cabezal" />
      </span>
    </span>
  );
}

export function PreviewReferencia({ size = "mini" }: { size?: Size }) {
  return (
    <span className={`tp tp-referencia tp-${size}`} aria-hidden="true">
      <span className="tp-ref-izq">
        <span className="tp-ref-video">
          <Foto escena="volcan" />
          <span className="tp-ref-play">
            <Play className="tp-icono" />
          </span>
          <span className="tp-ref-titulo">El volcán en 60 segundos</span>
          <span className="tp-ref-dur">1:04</span>
        </span>
        <span className="tp-ref-meta">1.2 M vistas · hace 3 días</span>
        <span className="tp-ref-curva">
          <svg viewBox="0 0 100 40" className="tp-ref-svg">
            {marcasRetencion.map(([n, a, b, c]) => (
              <rect key={n} x={a} y={0} width={b - a} height={40} fill={c} />
            ))}
            <path className="tp-area" d="M0,3 C3,6 5,12 10,15 S16,16 20,12 S26,12 30,17 S44,21 50,17 S56,15 60,21 S80,26 88,27 S96,24 100,23 L100,40 L0,40 Z" />
            <path className="tp-curva" pathLength={1} d="M0,3 C3,6 5,12 10,15 S16,16 20,12 S26,12 30,17 S44,21 50,17 S56,15 60,21 S80,26 88,27 S96,24 100,23" />
          </svg>
          <span className="tp-ref-leyenda">
            {marcasRetencion.map(([n, , , c]) => (
              <span key={n}>
                <span className="tp-punto" style={{ background: c }} />
                {n}
              </span>
            ))}
          </span>
        </span>
      </span>
      <span className="tp-ref-receta">
        <span className="tp-ref-receta-titulo">Receta</span>
        {["Gancho en 2 s", "Cortes de ~2 s", "Dura 45–70 s"].map((linea, i) => (
          <span key={linea} className="tp-ref-paso">
            <span className="tp-ref-num">{i + 1}</span>
            {linea}
          </span>
        ))}
      </span>
    </span>
  );
}

function FechaEvento({ dia, mes }: { dia: string; mes: string }) {
  return (
    <span className="tp-ev-fecha">
      <span className="tp-ev-dia">{dia}</span>
      <span className="tp-ev-mes">{mes}</span>
    </span>
  );
}

export function PreviewEvento({ size = "mini" }: { size?: Size }) {
  return (
    <span className={`tp tp-evento tp-${size}`} aria-hidden="true">
      <span className="tp-ev-fondo tp-ev-fondo-2">
        <FechaEvento dia="20" mes="dic" />
        <span className="tp-ev-lineas" />
      </span>
      <span className="tp-ev-fondo tp-ev-fondo-1">
        <FechaEvento dia="06" mes="dic" />
        <span className="tp-ev-lineas" />
      </span>
      <span className="tp-ev-tarjeta">
        <FechaEvento dia="13" mes="dic" />
        <span className="tp-ev-info">
          <span className="tp-ev-verificado">✓ Verificado</span>
          <span className="tp-ev-nombre">Noche de faroles</span>
          <span className="tp-ev-dato">
            <MapPin className="tp-icono" />
            Plaza central
          </span>
          <span className="tp-ev-dato">
            <Clock className="tp-icono" />
            Sáb · 7:00 p. m.
          </span>
          <span className="tp-ev-dato">
            <Ticket className="tp-icono" />
            Entrada $5
          </span>
          <span className="tp-ev-fuente">
            <span className="tp-favicon" />
            Instagram · @cultura.demo
          </span>
        </span>
      </span>
    </span>
  );
}

export function TemplatePreview({ kind, size = "mini" }: { kind: PreviewKind; size?: Size }) {
  if (kind === "post") return <PreviewPost size={size} />;
  if (kind === "clips") return <PreviewClips size={size} />;
  if (kind === "virales") return <PreviewReferencia size={size} />;
  return <PreviewEvento size={size} />;
}
