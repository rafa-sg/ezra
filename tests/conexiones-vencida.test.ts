import test, { before } from "node:test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

process.env.EZRA_DATA_DIR = path.resolve(`work/conexiones-vencida-${process.pid}-${Date.now()}`);
process.env.EZRA_TOKEN_KEY = Buffer.alloc(32, 3).toString("base64");
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
let conexiones: typeof import("../src/lib/granjas/conexiones");
let db: typeof import("../src/lib/granjas/db");
let cripto: typeof import("../src/lib/granjas/cripto");
before(async () => {
  await mkdir(process.env.EZRA_DATA_DIR!, { recursive: true });
  conexiones = await import("../src/lib/granjas/conexiones");
  db = await import("../src/lib/granjas/db");
  cripto = await import("../src/lib/granjas/cripto");
});

const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

test("conexión: con llave de renovación no vence con el acceso de 1 h; sin llave, sí", () => {
  assert.equal(conexiones.expiraConexion({ refresco: "r" }, hace(10)), null);
  assert.equal(conexiones.expiraConexion({ refresco: "r", expiraRefresco: "2027-01-01T00:00:00Z" }, hace(10)), "2027-01-01T00:00:00Z");
  assert.equal(conexiones.expiraConexion({}, "2027-02-01T00:00:00Z"), "2027-02-01T00:00:00Z");
});

test("conexión guardada antes del arreglo: acceso vencido pero con llave de renovación no se muestra «vencida»", () => {
  const insertar = (id: string, cuenta: string, secreto: object) =>
    db.base()
      .prepare(
        `insert into conexiones (id, espacio_id, canal, alcance, dueno_id, conectado_por, cuenta_id, estado, identidad, capacidades, permisos, opciones, token_cifrado, expira, verificado, ultimo_error, ultimo_error_fecha, creado, actualizado)
         values (?, 'spotmi', 'youtube', 'compartida', null, null, ?, 'restringida', '{"id":"x","nombre":"Canal"}', '[]', '[]', '[]', ?, ?, ?, '', null, ?, ?)`,
      )
      .run(id, cuenta, cripto.cifrar(secreto), hace(30), hace(60), hace(60), hace(30));
  insertar("00000000-0000-4000-8000-000000000001", "UC1", { acceso: "a", refresco: "r", expiraAcceso: hace(30) });
  insertar("00000000-0000-4000-8000-000000000002", "UC2", { acceso: "a", expiraAcceso: hace(30) });
  assert.equal(conexiones.leerConexionId("00000000-0000-4000-8000-000000000001").estado, "restringida");
  assert.equal(conexiones.leerConexionId("00000000-0000-4000-8000-000000000002").estado, "vencida");
});
