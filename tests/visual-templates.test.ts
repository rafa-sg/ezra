import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { visualTemplates } from "../src/lib/granjas/visual-templates";
process.env.EZRA_DATA_DIR = path.resolve(`work/visual-templates-${process.pid}-${Date.now()}`);
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
test("visual templates: every card creates a farm with its correct purpose and no execution", async () => {
  const store = await import("../src/lib/granjas/almacen");
  const model = await import("../src/lib/granjas/modelo");
  const db = await import("../src/lib/granjas/db");
  const purposes = { post: "instagram_post", clips: "clips", virales: "radar_viral", eventos: "eventos_el_salvador" };
  for (const [kind, template] of Object.entries(visualTemplates)) {
    const request = template.request;
    const farm = request.accion === "crear" ? store.crearGranja(model.datosGranjaSchema.parse(request.datos), model.grafoSchema.parse(request.grafo)) : store.crearDesdeReceta(request.clave);
    assert.equal(farm.ajustes.purpose, purposes[kind as keyof typeof purposes]);
    assert.ok(template.requirement.length > 20);
    if (kind === "post") { assert.equal(farm.grafo.nodos.length, 0); assert.deepEqual(farm.canales, []); }
    else { assert.ok(farm.grafo.nodos.length > 0); assert.deepEqual(model.validarGrafo(farm.grafo), []); }
  }
  assert.equal((db.base().prepare("select count(*) as n from ejecuciones").get() as {n:number}).n, 0);
  assert.equal((db.base().prepare("select count(*) as n from trabajos").get() as {n:number}).n, 0);
});
test("visual templates: separate creations do not share graph node IDs", async () => {
  const store = await import("../src/lib/granjas/almacen");
  const a = store.crearDesdeReceta(visualTemplates.clips.request.clave);
  const b = store.crearDesdeReceta(visualTemplates.clips.request.clave);
  assert.notEqual(a.id, b.id);
  assert.ok(b.grafo.nodos.every((node) => !a.grafo.nodos.some((other) => other.id === node.id)));
});
