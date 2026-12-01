"use client";
import { useState } from "react";
import spotmiIcono from "../../../../assets/marca/spotmi-icono.png";
import "./conexiones-galeria.css";

/**
 * Logo de cada conexión: el ícono oficial que publica cada sitio (favicon), pedido al servicio de
 * íconos de Google por dominio. Si no carga (sin internet, bloqueado), queda la inicial con su color.
 * Spotmi usa su logo del proyecto.
 */
const marcas = {
  claude: { inicial: "C", fondo: "#d97757", dominio: "claude.ai" },
  astra: { inicial: "Cx", fondo: "#111827", dominio: "chatgpt.com" },
  gemini: { inicial: "G", fondo: "linear-gradient(135deg,#4285f4,#9b72cb 60%,#d96570)", dominio: "gemini.google.com" },
  youtube: { inicial: "YT", fondo: "#ff0033", dominio: "youtube.com" },
  instagram: { inicial: "IG", fondo: "linear-gradient(45deg,#f9a825,#e1306c 50%,#833ab4)", dominio: "instagram.com" },
  facebook: { inicial: "FB", fondo: "#1877f2", dominio: "facebook.com" },
  tiktok: { inicial: "TT", fondo: "#000", dominio: "tiktok.com" },
  n8n: { inicial: "n8n", fondo: "#ea4b71", dominio: "n8n.io" },
  spotmi: { inicial: "S", fondo: "#fff", dominio: "" },
  spotmi_lectura: { inicial: "S", fondo: "#fff", dominio: "" },
} as const;
export type MarcaConexion = keyof typeof marcas;

const icono = (dominio: string) => `https://www.google.com/s2/favicons?domain=${dominio}&sz=128`;

export function LogoConexion({ id }: { id: MarcaConexion }) {
  const m = marcas[id];
  const [fallo, setFallo] = useState(false);
  const src = id === "spotmi" || id === "spotmi_lectura" ? spotmiIcono.src : m.dominio ? icono(m.dominio) : "";
  if (src && !fallo)
    return (
      <span className="cx-logo cx-logo-imagen" aria-hidden="true">
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFallo(true)} />
      </span>
    );
  return (
    <span className={`cx-logo ${m.inicial.length > 2 ? "cx-logo-largo" : ""}`} style={{ background: m.fondo, color: "#fff" }} aria-hidden="true">
      {m.inicial}
    </span>
  );
}
