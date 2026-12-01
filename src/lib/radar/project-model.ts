import { z } from "zod";
import { guionVerticalSchema } from "./modelo";
import { characterReferenceSchema } from "./personaje-modelo";
export const videoProjectDraftSchema = z.object({
  title: z.string().trim().min(2).max(120),
  script: guionVerticalSchema.refine((s) => s.escenas.length <= 50 && s.escenas.reduce((n, e) => n + e.segundos, 0) <= 180, "Máximo 50 escenas y 180 segundos."),
  character: characterReferenceSchema,
  sceneMedia: z.array(z.object({ id: z.string().uuid(), mime: z.string().regex(/^(image|video)\/[a-zA-Z0-9.+-]+$/) }).nullable()).max(50),
});
export const videoProjectSchema = videoProjectDraftSchema.extend({ id: z.string().uuid(), updated: z.string().datetime() });
export const projectLibrarySchema = z.object({ revision: z.number().int().min(0), projects: z.array(videoProjectSchema).max(30) });
export type VideoProjectDraft = z.infer<typeof videoProjectDraftSchema>;
export type VideoProject = z.infer<typeof videoProjectSchema>;
export type ProjectLibrary = z.infer<typeof projectLibrarySchema>;
export function productionBrief(project: VideoProjectDraft) {
  return [`# ${project.title}`, "Formato: vertical 9:16. Los textos se añaden en montaje.", `Personaje: ${project.character.name || "Sin personaje definido"}`, project.character.instructions, "Adjunta las fotos de identidad al generador; el texto no sustituye las referencias.", ...project.script.escenas.map((scene, i) => `\n## Escena ${i + 1} · ${scene.segundos} s\nVisual y acción: ${scene.promptVisual}\nNarración: ${scene.narracion}\nTexto en pantalla: ${scene.textoPantalla}\nMedio actual: ${project.sceneMedia[i]?.id ?? "Pendiente"}`)].join("\n");
}
