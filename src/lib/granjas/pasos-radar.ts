import type { Ejecucion } from "./ejecucion";
import type { Nodo } from "./modelo";
import type { ResultadoLocal } from "./pasos-eventos";
import {
  listarNichos,
  listarVideos,
  purgarVideosCaducados,
  listarFamilias,
  listarVersiones,
} from "../radar/almacen";
import { resumirTopGanadores } from "../radar/emergentes";
import { generarGuionDesdePrompt } from "../radar/analisis";

export const esGranjaRadar = (e: Pick<Ejecucion, "instantanea">) =>
  e.instantanea.ajustes?.purpose === "radar_viral";

/**
 * Paso «Radar de videos»: purga videos caducados (>30 días) y recupera los videos
 * virales y emergentes más prometedores de los nichos activos.
 * Costo: $0, local sin IA.
 */
export async function radarPaso(): Promise<ResultadoLocal> {
  // 1. Purga honesta de datos de terceros expirados
  purgarVideosCaducados();

  // 2. Nichos activos
  const nichos = listarNichos().filter((n) => n.activo);
  const nichoPrincipal = nichos[0];

  // 3. Videos recolectados en el radar
  const videos = listarVideos({
    nichoId: nichoPrincipal?.id,
    limite: 20,
  });

  if (!videos.length) {
    return {
      artefactos: [
        {
          tipo: "investigacion",
          contenido:
            "Radar Viral: No hay videos registrados aún. Agrega perfiles o importa enlaces desde la sección Radar en el Estudio.",
        },
      ],
      detalle: "Sin videos en el radar; importa perfiles o enlaces en el Estudio.",
    };
  }

  const top = resumirTopGanadores(videos, 5);
  const contenido = JSON.stringify(
    {
      nicho: nichoPrincipal?.nombre ?? "General",
      totalVideos: videos.length,
      topGanadores: top,
      videos: videos.slice(0, 10).map((v) => ({
        titulo: v.titulo,
        autor: v.autor,
        plataforma: v.plataforma,
        url: v.url,
        scoreEmergente: v.scoreEmergente,
        ratioDespegue: v.ratioDespegue,
        vistasHora: v.vistasHora,
        vistasDia: v.vistasDia,
        clasificacion: v.clasificacion,
      })),
    },
    null,
    2,
  );

  return {
    artefactos: [
      {
        tipo: "investigacion",
        contenido,
      },
    ],
    detalle: `Radar procesó ${videos.length} videos (${top.emergentes.length} emergentes, ${top.virales.length} virales).`,
  };
}

/**
 * Paso «Análisis y Guion»: toma los videos y patrones del paso anterior y produce un guion
 * vertical por escenas con gancho de 0-3 s optimizado para retención.
 */
export async function analisisRadarPaso(
  ejecucion: Ejecucion,
  nodo: Nodo,
): Promise<ResultadoLocal> {
  const tema =
    nodo.instrucciones.trim() ||
    ejecucion.alcance ||
    "Tendencias Virales";

  // Buscar si hay una versión activa de prompt en el laboratorio
  const familias = listarFamilias();
  const familia = familias[0];
  let promptTexto =
    "Escribe un guion corto de alta retención para video vertical (TikTok/Shorts/Reels) con gancho potente en los primeros 3 segundos y estructura dinámica.";

  if (familia) {
    const versiones = listarVersiones(familia.id);
    if (versiones.length > 0) {
      promptTexto = versiones[0].textoPrompt;
    }
  }

  try {
    const proveedor = (nodo.proveedor === "gemini" ? "gemini" : "claude") as
      | "claude"
      | "astra"
      | "gemini";
    const guion = await generarGuionDesdePrompt(
      promptTexto,
      tema,
      30,
      proveedor,
    );

    return {
      artefactos: [
        {
          tipo: "guion",
          contenido: JSON.stringify(guion, null, 2),
        },
      ],
      detalle: `Guion vertical generado con ${guion.escenas.length} escenas y gancho: «${guion.gancho0a3s.slice(0, 40)}...»`,
    };
  } catch (err) {
    // Sin guion real no se inventa una plantilla: el paso se detiene y dice por qué.
    const mensaje = err instanceof Error ? err.message : String(err);
    return { artefactos: [], detalle: `No se pudo generar el guion: ${mensaje.slice(0, 200)}`, bloqueado: true };
  }
}
