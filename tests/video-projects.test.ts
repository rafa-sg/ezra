import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { productionBrief, videoProjectDraftSchema } from "../src/lib/radar/project-model";
process.env.EZRA_DATA_DIR = path.resolve(`work/video-projects-${process.pid}-${Date.now()}`);
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
const draft = videoProjectDraftSchema.parse({ title: "Rodrigo y las uvas", script: { titulo: "Rodrigo y las uvas", gancho0a3s: "Mira estas uvas", duracionTotalSegundos: 5, escenas: [{ numero: 1, segundos: 5, narracion: "Hola", promptVisual: "Rodrigo pisa uvas" }] }, character: { name: "Rodrigo" }, sceneMedia: [null] });
test("video projects: persists snapshots, isolates users and refuses stale overwrites", async () => {
  const { saveProject, readProjects } = await import("../src/lib/radar/projects");
  const saved = saveProject("user-a", 0, undefined, draft);
  assert.equal(readProjects("user-a").projects[0].character.name, "Rodrigo");
  assert.equal(readProjects("user-b").projects.length, 0);
  assert.throws(() => saveProject("user-a", 0, saved.project.id, draft), /otra ventana/);
  assert.throws(() => saveProject("user-b", 0, saved.project.id, draft), /no encontrado/);
  const next = saveProject("user-a", 1, saved.project.id, { ...draft, title: "Nuevo título" });
  assert.equal(next.projects.length, 1);
  assert.equal(next.projects[0].title, "Nuevo título");
});
test("video projects: missing media cannot be saved and scripts over 180 seconds are rejected", async () => {
  const { saveProject, readProjects } = await import("../src/lib/radar/projects");
  assert.throws(() => saveProject("user-missing", 0, undefined, { ...draft, sceneMedia: [{ id: "ab6df8b2-327a-432c-a0e3-228b9e315ed0", mime: "video/mp4" }] }));
  assert.equal(readProjects("user-missing").revision, 0);
  assert.equal(videoProjectDraftSchema.safeParse({ ...draft, script: { ...draft.script, escenas: Array.from({ length: 4 }, (_, i) => ({ ...draft.script.escenas[0], numero: i + 1, segundos: 60 })) } }).success, false);
});
test("video projects: production brief carries scene timing, action and narration", () => {
  const brief = productionBrief(draft);
  assert.match(brief, /Escena 1 · 5 s/); assert.match(brief, /Rodrigo pisa uvas/); assert.match(brief, /Narración: Hola/); assert.match(brief, /Adjunta las fotos/);
});
