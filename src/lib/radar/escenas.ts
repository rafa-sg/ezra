import { WorkflowError } from "../workflow";
import { PASO_IMAGEN_IA, registrarConsumo } from "../granjas/consumo";
import { estadoImagenesAstra, estadoImagenesIA, LICENCIA_IA, LICENCIA_IA_ASTRA, MODELO_ASTRA } from "../granjas/imagen-ia";
import { guardarMedio, type Medio } from "../granjas/medios";

import { prepareCharacterImages, characterPrompt, type ReferenceImage } from "./personaje";
import type { CharacterReference } from "./personaje-modelo";

type Imagen = { bytes: Buffer; mime: string };
export type GeneradoresImagen = {
  gemini?: (prompt: string, references?: ReferenceImage[]) => Promise<Imagen>;
  astra?: (prompt: string, references?: ReferenceImage[]) => Promise<Imagen>;
};

/** Lo que se le pide al modelo: la toma de la escena, vertical y sin texto, logos ni personas reales. */
export function promptImagenEscena(promptVisual: string, reference?: CharacterReference) {
  return `${promptVisual.trim().slice(0, 1500)}

Vertical 9:16 frame for a short-form video scene. Cinematic, vivid colors, clear subject in the center.
No text, letters, subtitles, logos, watermarks or brands.
${reference?.mediaIds.length ? characterPrompt(reference) : "No real or famous people."}`;
}

const esCuota = (motivo: string) => /429|quota|cuota|billing|free_tier|facturaci/i.test(motivo);

/**
 * Imagen de una escena del guion. Gemini si está encendido (formato 9:16); si no tiene cuota o
 * facturación, Astra (Codex con ChatGPT). Cuenta para el límite diario de imágenes IA de Consumo.
 */
export async function generarImagenEscena(
  promptVisual: string,
  datos: { titulo: string; numero: number; characterReference?: CharacterReference },
  generadores: GeneradoresImagen = {},
): Promise<Medio> {
  if (!promptVisual.trim()) throw new WorkflowError("La escena no tiene descripción visual.", 422);
  const references = datos.characterReference ? await prepareCharacterImages(datos.characterReference) : [];
  const prompt = promptImagenEscena(promptVisual, datos.characterReference);
  const contexto = { origen: "granja" as const, paso: PASO_IMAGEN_IA };
  let imagen: Imagen | null = null;
  let modelo = "";
  let licencia = LICENCIA_IA;
  let motivoGemini = "";

  const gemini = await estadoImagenesIA();
  if (gemini.activa && !gemini.aviso) {
    try {
      imagen = generadores.gemini
        ? await generadores.gemini(prompt, references)
        : await (await import("../ia/gemini")).generarImagenGemini(contexto, prompt, { aspecto: "9:16", referencias: references });
      modelo = gemini.modelo;
    } catch (error) {
      motivoGemini = error instanceof Error ? error.message : String(error);
      if (!esCuota(motivoGemini)) throw new WorkflowError(`Gemini no generó la imagen: ${motivoGemini.slice(0, 200)}`, 502);
    }
  } else motivoGemini = gemini.motivo || gemini.aviso;

  if (!imagen) {
    const astra = estadoImagenesAstra();
    if (!astra.activa) throw new WorkflowError(astra.motivo || motivoGemini || "La generación de imágenes está apagada.", 422);
    const inicio = Date.now();
    try {
      imagen = generadores.astra
        ? await generadores.astra(prompt, references)
        : await (await import("../ia/astra-imagen")).generarImagenAstra(prompt, { referencias: references, aspecto: "9:16" });
      registrarConsumo({ ...contexto, modelo: MODELO_ASTRA, busqueda: false, consultasBusqueda: 0, duracionMs: Date.now() - inicio });
    } catch (error) {
      const motivo = error instanceof Error ? error.message.slice(0, 200) : "error";
      registrarConsumo({ ...contexto, modelo: MODELO_ASTRA, busqueda: false, consultasBusqueda: 0, duracionMs: Date.now() - inicio, error: motivo });
      throw new WorkflowError(
        `No se pudo generar la imagen.${motivoGemini ? ` Gemini: ${motivoGemini.slice(0, 120)}.` : ""} Astra: ${motivo}`,
        502,
      );
    }
    modelo = MODELO_ASTRA;
    licencia = LICENCIA_IA_ASTRA;
  }

  return guardarMedio(imagen.bytes, {
    nombre: `Escena ${datos.numero} · ${datos.titulo}`.slice(0, 200),
    procedencia: { origen: "ia", nota: `Generada con ${modelo} para la escena ${datos.numero} de «${datos.titulo}».`, herramienta: modelo, fuentes: datos.characterReference?.mediaIds ?? [] },
    licencia,
    generado: true,
  });
}
