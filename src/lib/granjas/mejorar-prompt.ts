import { WorkflowError } from "../workflow";
import { crearEncargo } from "../produccion/modelo";
import { generarLocal, type EntregaIA } from "../produccion/proveedores";

export const MAX_OBJETIVO = 2000;
const formatos = { publicacion: "publicaciones, textos e imágenes", carrusel: "carruseles", video: "videos" } as const;
export type FormatoGranja = keyof typeof formatos;

export function promptMejorar(texto: string, contexto: { nombre?: string; formato?: FormatoGranja } = {}) {
  return `Eres experto en escribir instrucciones (prompts) para agentes de IA que preparan contenido para redes sociales de Spotmi, una marca de El Salvador.

Reescribe la petición del usuario como instrucciones claras para la granja${contexto.nombre ? ` «${contexto.nombre}»` : ""}${contexto.formato ? `, que prepara ${formatos[contexto.formato]}` : ""}.

PETICIÓN ORIGINAL:
"""
${texto.trim().slice(0, 4000)}
"""

Reglas:
- Conserva exactamente lo que el usuario quiere; no agregues objetivos nuevos ni cambies su intención.
- Estructura: objetivo en una frase, qué recibe (insumos), qué entrega (formatos, medidas, textos por red) y reglas.
- Si menciona tipos o variantes (por ejemplo anuncio, evento, marketing), explica en una línea qué cambia en cada uno.
- Incluye siempre estas reglas: no inventar datos (precios, fechas, lugares); si falta algo, marcarlo como [FALTA: dato]; usar solo material propio o con permiso; todo queda para revisión antes de publicar.
- Español, segunda persona («Crea…», «Entrega…»), listas cortas, sin adornos ni explicaciones tuyas.
- Máximo 1,800 caracteres.

Responde SOLO con el prompt mejorado, sin comillas, sin bloque de código y sin texto antes o después.`;
}

/** Quita bloques de código, comillas envolventes y frases de presentación; recorta al máximo del objetivo. */
export function limpiarPromptMejorado(texto: string): string {
  let t = texto.trim();
  const bloque = t.match(/```(?:\w+)?\s*([\s\S]*?)```/);
  if (bloque) t = bloque[1].trim();
  t = t.replace(/^(aqu[ií] (tienes|est[aá]) (el|tu) prompt[^:\n]*:|prompt mejorado:)\s*/i, "").trim();
  if (/^["«“].*["»”]$/s.test(t)) t = t.slice(1, -1).trim();
  if (t.length > MAX_OBJETIVO) {
    const corte = t.slice(0, MAX_OBJETIVO);
    const salto = corte.lastIndexOf("\n");
    t = (salto > MAX_OBJETIVO * 0.7 ? corte.slice(0, salto) : corte).trim();
  }
  if (t.length < 20) throw new WorkflowError("La IA no devolvió un prompt útil. Inténtalo otra vez.", 502);
  return t;
}

/** Mejora el objetivo de una granja con la IA local de esta Mac (Claude o Astra). No cambia nada guardado. */
export async function mejorarPrompt(
  texto: string,
  opciones: { nombre?: string; formato?: FormatoGranja; proveedor?: "claude" | "astra"; generar?: (prompt: string) => Promise<EntregaIA> } = {},
): Promise<string> {
  if (texto.trim().length < 5) throw new WorkflowError("Escribe primero qué necesitas, aunque sea en pocas palabras.", 422);
  const prompt = promptMejorar(texto, opciones);
  const generar =
    opciones.generar ??
    ((p: string) =>
      generarLocal(
        crearEncargo({
          titulo: `Mejorar prompt · ${opciones.nombre || "granja"}`,
          agente: "descripcion",
          proveedor: opciones.proveedor ?? "claude",
          canales: ["instagram"],
          encargo: "Reescribir el objetivo de una granja como un prompt claro.",
          resultado: "",
          fuentes: [],
          fechaPrevista: "",
        }),
        { prompt: p, contexto: { origen: "granja", paso: "Granjas · Mejorar prompt" } },
      ));
  return limpiarPromptMejorado((await generar(prompt)).texto);
}
