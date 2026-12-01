import { z } from "zod";
import { datosGranjaSchema, type Granja } from "./modelo";
export const clipSetupSchema = z.object({
  mediaIds: z.array(z.string().uuid()).max(20), referenceId: z.string().uuid().nullable(),
  minimo: z.number().int().min(1).max(8), maximo: z.number().int().min(1).max(8),
  segundosMin: z.number().int().min(5).max(60), segundosMax: z.number().int().min(10).max(90),
  instructions: z.string().max(8000),
}).refine((v) => v.minimo <= v.maximo, "La cantidad mínima no puede superar la máxima.").refine((v) => v.segundosMin <= v.segundosMax, "La duración mínima no puede superar la máxima.");
export type ClipSetup = z.infer<typeof clipSetupSchema>;
export function clipSetupNodes(farm: Granja) {
  const material = farm.grafo.nodos.filter((n) => n.tipo === "medios");
  const reference = farm.grafo.nodos.filter((n) => n.tipo === "agente" && n.agente === "virales");
  const moments = farm.grafo.nodos.filter((n) => n.tipo === "agente" && n.agente === "shorts");
  return material.length === 1 && reference.length === 1 && moments.length === 1 ? { material: material[0], reference: reference[0], moments: moments[0] } : null;
}
export function initialClipSetup(farm: Granja): ClipSetup | null {
  const nodes = clipSetupNodes(farm); if (!nodes) return null;
  return { mediaIds: nodes.material.medios, referenceId: nodes.reference.encargoId, ...(farm.ajustes.clips ?? { minimo: 3, maximo: 8, segundosMin: 15, segundosMax: 60 }), instructions: nodes.moments.instrucciones };
}
export function prepareClipSetup(farm: Granja, input: ClipSetup) {
  const data = clipSetupSchema.parse(input); const nodes = clipSetupNodes(farm);
  if (!nodes) throw new Error("Este flujo tiene pasos personalizados. Configúralos en Avanzada para no modificar el paso equivocado.");
  const { minimo, maximo, segundosMin, segundosMax } = data;
  return {
    datos: datosGranjaSchema.parse({ ...farm, ajustes: { ...farm.ajustes, clips: { minimo, maximo, segundosMin, segundosMax } } }),
    grafo: { ...farm.grafo, nodos: farm.grafo.nodos.map((node) => node.id === nodes.material.id ? { ...node, medios: data.mediaIds } : node.id === nodes.reference.id ? { ...node, encargoId: data.referenceId } : node.id === nodes.moments.id ? { ...node, instrucciones: data.instructions } : node) },
  };
}
