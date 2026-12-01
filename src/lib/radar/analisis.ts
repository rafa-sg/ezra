import { WorkflowError } from "../workflow";
import { crearEncargo } from "../produccion/modelo";
import { generarGemini, generarLocal } from "../produccion/proveedores";
import { resumirTopGanadores } from "./emergentes";
import {
  guionVerticalSchema,
  propuestaMejoraSchema,
  type GuionVertical,
  type PropuestaMejora,
  type PromptExperimento,
  type PromptVersion,
  type VideoRadar,
} from "./modelo";

function extraerJson<T>(texto: string): T {
  const jsonMatch = texto.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  const cadena = jsonMatch ? jsonMatch[1].trim() : texto.trim();
  try {
    return JSON.parse(cadena) as T;
  } catch {
    // Buscar la primera llave { y la última }
    const inicio = cadena.indexOf("{");
    const fin = cadena.lastIndexOf("}");
    if (inicio !== -1 && fin > inicio) {
      return JSON.parse(cadena.slice(inicio, fin + 1)) as T;
    }
    throw new WorkflowError("La IA no devolvió un formato JSON válido.", 502);
  }
}

/**
 * Prompt estructurado de ingeniería inversa y evolución de prompts.
 */
export function construirPromptAnalisis(
  nichoNombre: string,
  topGanadores: ReturnType<typeof resumirTopGanadores>,
  versionActual: PromptVersion,
  experimentos: PromptExperimento[],
): string {
  const resumenVideos = JSON.stringify(topGanadores, null, 2);

  const historialExp = experimentos
    .slice(0, 5)
    .map(
      (e, i) =>
        `- Exp ${i + 1}: Calificación: ${e.calificacion} | Vistas: ${e.vistas ?? "N/A"} | Retención: ${e.retencionPorcentaje ? `${e.retencionPorcentaje}%` : "N/A"} | Aprendizaje: ${e.aprendizajes || "Ninguno"}`,
    )
    .join("\n");

  return `Actúa como especialista de ingeniería inversa de contenido viral en redes sociales y optimización de prompts.
Nicho analizado: "${nichoNombre}".

DATOS DE REFERENCIA DE HOY (Top ganadores analizados):
${resumenVideos}

VERSIÓN ACTUAL DEL PROMPT (v${versionActual.version}):
"""
${versionActual.textoPrompt}
"""

HISTORIAL DE RESULTADOS Y EXPERIMENTOS REALES DEL PROPIETARIO:
${historialExp || "(Sin experimentos previos registrados)"}

TAREA:
1. Desarma por qué funcionan los videos ganadores del día en este nicho (gancho de los primeros 0–3 s, conflicto/giro, ritmo, estilo visual, copy).
2. Identifica qué patrones están funcionando hoy vs qué está perdiendo tracción o cayendo.
3. Propón una NUEVA VERSIÓN CONCRETA DEL PROMPT (v${versionActual.version + 1}) que incorpore los aprendizajes de los ganadores emergentes y los experimentos reales del usuario.

Devuelve ÚNICAMENTE un objeto JSON válido con la siguiente estructura:
{
  "patronesGanadores": {
    "gancho": "análisis del gancho de los primeros 3 segundos...",
    "conflicto": "conflicto o giro que retiene...",
    "ritmo": "velocidad de cortes y ritmo...",
    "esteticaVisual": "estética y estilo visual...",
    "copy": "enfoque del copy y caption..."
  },
  "queEstaFuncionando": ["punto 1", "punto 2", "punto 3"],
  "queEstaCayendo": ["punto 1", "punto 2"],
  "propuestaVersion": {
    "textoPrompt": "texto completo del nuevo prompt v${versionActual.version + 1} listo para usar...",
    "cambios": "resumen de qué se cambió respecto a la versión anterior...",
    "hipotesis": "por qué esta versión debería tener mejor retención y despegue..."
  }
}`;
}

/**
 * Ejecuta el análisis y evolución del prompt con el proveedor elegido (por defecto local: 'claude' o 'astra').
 */
export async function analizarGanadoresYMejorarPrompt(
  nichoNombre: string,
  videos: VideoRadar[],
  versionActual: PromptVersion,
  experimentos: PromptExperimento[],
  proveedor: "claude" | "astra" | "gemini" = "claude",
): Promise<PropuestaMejora> {
  const top = resumirTopGanadores(videos, 5);
  const prompt = construirPromptAnalisis(nichoNombre, top, versionActual, experimentos);

  const encargo = crearEncargo({
    titulo: `Análisis Radar · ${nichoNombre}`,
    agente: "virales",
    proveedor,
    canales: ["youtube", "tiktok", "instagram"],
    encargo: "Ingeniería inversa de ganadores y evolución de prompt.",
    resultado: "",
    fuentes: [],
    fechaPrevista: "",
  });

  const entrega =
    proveedor === "gemini"
      ? await generarGemini(encargo, prompt, {
          origen: "granja",
          paso: "Radar · Análisis de Ganadores",
        })
      : await generarLocal(encargo, {
          prompt,
          contexto: {
            origen: "granja",
            paso: "Radar · Análisis de Ganadores",
          },
        });

  const crudo = extraerJson<unknown>(entrega.texto);
  return propuestaMejoraSchema.parse(crudo);
}

/**
 * Genera un guion vertical por escenas a partir de un prompt aprobado.
 */
/** Bloque de referencia: solo la forma del video ajeno (título, duración, métricas), nunca su contenido. */
export function bloqueReferencia(ref: Pick<VideoRadar, "titulo" | "plataforma" | "duracion" | "vistasDia" | "ratioDespegue"> | null) {
  if (!ref) return "";
  return `
VIDEO DE REFERENCIA (solo como molde de estructura, NO lo copies):
- Título: "${ref.titulo.replace(/"/g, "'").slice(0, 200)}"
- Plataforma: ${ref.plataforma}${ref.duracion ? ` · ${ref.duracion} s` : ""} · ${ref.vistasDia} vistas/día${ref.ratioDespegue > 0 ? ` · ${ref.ratioDespegue}× el promedio de su canal` : ""}
Deduce del título qué tipo de gancho, conflicto y giro lo hacen funcionar y aplica ESA estructura a una historia 100 % original del tema.
Prohibido: usar sus personajes, nombres, diálogos, título, escenas concretas o marca. Tu guion debe poder publicarse sin infringir derechos de nadie.
`;
}

export async function generarGuionDesdePrompt(
  promptTexto: string,
  tema: string,
  duracionDeseadaSegundos = 30,
  proveedor: "claude" | "astra" | "gemini" = "claude",
  referencia: Parameters<typeof bloqueReferencia>[0] = null,
): Promise<GuionVertical> {
  const prompt = `Crea un guion de video vertical (9:16) optimizado para retención alta basado en este prompt y tema.

PROMPT BASE:
"""
${promptTexto}
"""

TEMA: "${tema}"
DURACIÓN OBJETIVO: ${duracionDeseadaSegundos} segundos.
${bloqueReferencia(referencia)}
REGLAS:
- Gancho ultra potente en los primeros 0 a 3 segundos.
- Divide en escenas numeradas, indicando duración en segundos de cada escena (sumando aprox ${duracionDeseadaSegundos}s).
- Cada escena debe incluir: texto en pantalla conciso, narración/audio, y un prompt visual descriptivo para generar o buscar la imagen/clip.

Devuelve ÚNICAMENTE un JSON con este formato:
{
  "titulo": "Título atractivo",
  "gancho0a3s": "Texto exacto del gancho inicial de 0 a 3 segundos",
  "duracionTotalSegundos": ${duracionDeseadaSegundos},
  "escenas": [
    {
      "numero": 1,
      "segundos": 3,
      "textoPantalla": "Texto visible en pantalla",
      "narracion": "Voz o narración",
      "promptVisual": "Instrucción visual detallada de la toma"
    }
  ],
  "llamadaAccion": "Llamada a la acción final"
}`;

  const encargo = crearEncargo({
    titulo: `Guion Vertical · ${tema}`,
    agente: "guion",
    proveedor,
    canales: ["youtube", "tiktok", "instagram"],
    encargo: "Generación de guion vertical por escenas.",
    resultado: "",
    fuentes: [],
    fechaPrevista: "",
  });

  const entrega =
    proveedor === "gemini"
      ? await generarGemini(encargo, prompt, {
          origen: "granja",
          paso: "Laboratorio · Guion Vertical",
        })
      : await generarLocal(encargo, {
          prompt,
          contexto: {
            origen: "granja",
            paso: "Laboratorio · Guion Vertical",
          },
        });

  const crudo = extraerJson<unknown>(entrega.texto);
  return guionVerticalSchema.parse(crudo);
}
