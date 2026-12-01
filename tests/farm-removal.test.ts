import test, { before } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
process.env.EZRA_DATA_DIR = path.resolve(`work/farm-removal-${process.pid}-${Date.now()}`);
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
let store: typeof import("../src/lib/granjas/almacen");
let db: typeof import("../src/lib/granjas/db");
let model: typeof import("../src/lib/granjas/modelo");
before(async () => {
  store = await import("../src/lib/granjas/almacen");
  db = await import("../src/lib/granjas/db");
  model = await import("../src/lib/granjas/modelo");
});
const create = (name: string) =>
  store.crearGranja(
    model.datosGranjaSchema.parse({
      nombre: name,
      objetivo: "Mi flujo personal",
      formato: "publicacion",
      canales: [],
      politicaFuentes: { dominios: [], maxFuentesPorPaso: 5 },
      ajustes: { zonaHoraria: "America/El_Salvador", purpose: "custom" },
    }),
  );
test("farm removal: duplicate selection is archived together, history kept, schedules stay off after restore", () => {
  const first = create("Duplicada");
  const second = create("Duplicada");
  db.base()
    .prepare("insert into horarios(granja_id, activa, actualizado) values (?,1,?)")
    .run(first.id, new Date().toISOString());
  const result = store.archiveFarms([first, second]);
  assert.ok(result.every((farm) => farm.estado === "archivada"));
  assert.equal(store.listarGranjas().filter((farm) => farm.estado !== "archivada").length, 0);
  assert.equal(
    (
      db
        .base()
        .prepare("select count(*) as n from granja_revisiones where granja_id = ?")
        .get(first.id) as { n: number }
    ).n,
    1,
  );
  const restored = store.actualizarGranja(first.id, result[0].revision, { estado: "activa" });
  assert.equal(restored.estado, "activa");
  assert.equal(
    (
      db.base().prepare("select activa from horarios where granja_id = ?").get(first.id) as {
        activa: number;
      }
    ).activa,
    0,
  );
});
test("farm removal: stale second revision rolls back the entire selection including schedule changes", () => {
  const first = create("Primera");
  const second = create("Segunda");
  db.base()
    .prepare("insert into horarios(granja_id, activa, actualizado) values (?,1,?)")
    .run(first.id, new Date().toISOString());
  store.actualizarGranja(second.id, second.revision, { estado: "pausada" });
  assert.throws(() => store.archiveFarms([first, second]), /otra ventana/);
  assert.equal(store.leerGranja(first.id).estado, "activa");
  assert.equal(store.leerGranja(first.id).revision, first.revision);
  assert.equal(
    (
      db.base().prepare("select activa from horarios where granja_id = ?").get(first.id) as {
        activa: number;
      }
    ).activa,
    1,
  );
  assert.throws(() => store.archiveFarms([first, first]), /distintas/);
});
test("farm removal: a queued task prevents removal and archived execution cannot resume", async () => {
  const execution = await import("../src/lib/granjas/ejecucion");
  const queue = await import("../src/lib/granjas/cola");
  const initial = create("Con ejecución");
  const node = model.nodoSchema.parse({
    id: crypto.randomUUID(),
    tipo: "revision",
    titulo: "Tu revisión",
    posicion: { x: 0, y: 0 },
  });
  const farm = store.actualizarGranja(initial.id, initial.revision, {
    grafo: { nodos: [node], aristas: [] },
  });
  const run = execution.iniciarEjecucion(farm.id, {
    confirmarIA: false,
    usuario: "fixture",
    encargos: new Map(),
  });
  queue.encolar("paso", { pasoId: crypto.randomUUID() }, { ejecucionId: run.id });
  assert.throws(() => store.archiveFarms([farm]), /tareas/);
  db.base().prepare("update trabajos set estado = 'cancelado' where ejecucion_id = ?").run(run.id);
  store.archiveFarms([farm]);
  assert.equal(execution.leerEjecucion(run.id).estado, "pausada");
  assert.throws(() => execution.reanudar(run.id), /Restaura/);
});
test("farm creation: starts with an empty graph, no destinations or inherited sources", () => {
  const farm = create("Mi nueva granja");
  assert.deepEqual(farm.grafo, { nodos: [], aristas: [] });
  assert.deepEqual(farm.canales, []);
  assert.deepEqual(farm.politicaFuentes.dominios, []);
  assert.equal(farm.receta, null);
});
