import test from "node:test";
import assert from "node:assert/strict";
import { limpiarPromptMejorado, mejorarPrompt, promptMejorar, MAX_OBJETIVO } from "../src/lib/granjas/mejorar-prompt";

test("mejorar prompt: pide conservar la intención, no inventar datos y revisión antes de publicar", () => {
  const p = promptMejorar("quiero posts de mis fotos para anuncios o eventos", { nombre: "Creación de Post", formato: "publicacion" });
  assert.match(p, /«Creación de Post»/);
  assert.match(p, /publicaciones, textos e imágenes/);
  assert.match(p, /\[FALTA: dato\]/);
  assert.match(p, /no agregues objetivos nuevos/);
});

test("mejorar prompt: limpia bloques de código, presentaciones y comillas; recorta a 2000", () => {
  assert.equal(limpiarPromptMejorado("Aquí tienes el prompt mejorado:\n```\nCrea publicaciones a partir de mis imágenes.\n```"), "Crea publicaciones a partir de mis imágenes.");
  assert.equal(limpiarPromptMejorado("«Crea publicaciones a partir de mis imágenes.»"), "Crea publicaciones a partir de mis imágenes.");
  const largo = limpiarPromptMejorado(Array.from({ length: 200 }, (_, i) => `- Regla número ${i} del prompt`).join("\n"));
  assert.ok(largo.length <= MAX_OBJETIVO && !largo.endsWith("-"));
  assert.throws(() => limpiarPromptMejorado("ok"), /prompt útil/);
});

test("mejorar prompt: usa el generador y rechaza textos vacíos", async () => {
  const r = await mejorarPrompt("hazme posts", { generar: async () => ({ texto: "Crea un post por cada imagen que subas, con texto para Instagram.", busquedaHtml: "" }) });
  assert.match(r, /^Crea un post/);
  await assert.rejects(mejorarPrompt("  "), /Escribe primero/);
});
