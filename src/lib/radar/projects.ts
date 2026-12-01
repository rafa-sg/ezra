import { randomUUID } from "node:crypto";
import { leerAjuste, guardarAjuste } from "../granjas/ajustes";
import { transaccion } from "../granjas/db";
import { leerMedio } from "../granjas/medios";
import { WorkflowError } from "../workflow";
import { projectLibrarySchema, videoProjectDraftSchema, type VideoProjectDraft } from "./project-model";
const key = (user: string) => `laboratorio:projects:${JSON.stringify(user)}`;
export const readProjects = (user: string) => leerAjuste(key(user), projectLibrarySchema, { revision: 0, projects: [] });
export function saveProject(user: string, revision: number, id: string | undefined, input: VideoProjectDraft) {
  const draft = videoProjectDraftSchema.parse(input);
  for (const media of draft.sceneMedia) if (media && leerMedio(media.id).mime !== media.mime) throw new WorkflowError("El tipo de medio no coincide.", 422);
  for (const mediaId of draft.character.mediaIds) if (!leerMedio(mediaId).mime.startsWith("image/")) throw new WorkflowError("La referencia debe ser una imagen.", 422);
  return transaccion(() => {
    const library = readProjects(user);
    if (library.revision !== revision) throw new WorkflowError("Los proyectos cambiaron en otra ventana. Actualiza la lista antes de guardar.", 409);
    if (id && !library.projects.some((p) => p.id === id)) throw new WorkflowError("Proyecto no encontrado.", 404);
    if (!id && library.projects.length >= 30) throw new WorkflowError("Máximo 30 proyectos. Actualiza uno existente.", 422);
    const project = { ...draft, id: id ?? randomUUID(), updated: new Date().toISOString() };
    const projects = [project, ...library.projects.filter((p) => p.id !== project.id)];
    return { ...guardarAjuste(key(user), projectLibrarySchema, { revision: revision + 1, projects }), project };
  });
}
