import test, { before } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";

process.env.EZRA_DATA_DIR = path.resolve(`work/borrar-vencidos-${process.pid}-${Date.now()}`);
process.env.EZRA_TOKEN_KEY = Buffer.alloc(32, 9).toString("base64");
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
let events: typeof import("../src/lib/granjas/eventos");
let db: typeof import("../src/lib/granjas/db");
before(async () => {
  await mkdir(process.env.EZRA_DATA_DIR!, { recursive: true });
  events = await import("../src/lib/granjas/eventos");
  db = await import("../src/lib/granjas/db");
});

const crear = (titulo: string) =>
  events.crearEvento({ titulo, fecha: "2099-01-10", fechaFin: null, hora: null, lugar: "Teatro", municipio: "", departamento: "San Salvador", categoria: "musica", precio: null, boletosUrl: null, fuenteUrl: "https://cultura.gob.sv/agenda", confirmadoEn: {}, sugerencias: {}, descripcion: "", imagenUrl: null, notaVerificacion: "", granjaId: null, ejecucionId: null });

test("borrar vencidos: sólo los que ya pasaron y no se enviaron; deja respaldo y auditoría", () => {
  const viejo = crear("Concierto que ya pasó");
  const enviado = crear("Pasado pero enviado a Spotmi");
  const ayer = crear("Termina hoy");
  const futuro = crear("Concierto futuro");
  const fijar = (id: string, fecha: string) => db.base().prepare("update eventos set fecha = ?, fecha_fin = null where id = ?").run(fecha, id);
  fijar(viejo.id, "2026-11-01");
  fijar(enviado.id, "2026-11-01");
  fijar(ayer.id, "2026-11-29");
  db.base().prepare("update eventos set spotmi_estado = 'aceptado', spotmi_propuesta_id = 'p1' where id = ?").run(enviado.id);
  // El conteo del botón usa la misma regla que el borrado: el enviado a Spotmi se conserva.
  assert.deepEqual(events.contarEventosVencidos("2026-11-29"), { borrables: 1, protegidos: 1 });
  const r = events.borrarEventosVencidos("propietario-prueba", "2026-11-29");
  assert.equal(r.borrados, 1);
  assert.ok(r.respaldo && existsSync(r.respaldo));
  const quedan = (db.base().prepare("select titulo from eventos order by titulo").all() as { titulo: string }[]).map((f) => f.titulo);
  assert.deepEqual(quedan, ["Concierto futuro", "Pasado pero enviado a Spotmi", "Termina hoy"].sort());
  assert.ok(futuro.id);
  const audit = db.base().prepare("select detalle from auditoria where accion = 'evento.borrar_vencidos'").get() as { detalle: string };
  assert.equal(JSON.parse(audit.detalle).eventos[0].titulo, "Concierto que ya pasó");
  assert.equal(events.borrarEventosVencidos("propietario-prueba", "2026-11-29").borrados, 0);
  assert.deepEqual(events.contarEventosVencidos("2026-11-29"), { borrables: 0, protegidos: 1 }, "tras borrar, el botón queda en 0");
});
