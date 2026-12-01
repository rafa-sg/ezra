import test, { before } from "node:test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

process.env.EZRA_DATA_DIR = path.resolve(`work/consumo-granja-${process.pid}-${Date.now()}`);
process.env.EZRA_GRANJAS_TRABAJADOR = "0";
let consumo: typeof import("../src/lib/granjas/consumo");
before(async () => {
  await mkdir(process.env.EZRA_DATA_DIR!, { recursive: true });
  consumo = await import("../src/lib/granjas/consumo");
});

test("gasto por granja: separa Gemini, Claude y Astra; cuenta llamadas, tokens y errores", () => {
  const fila = (granjaId: string | null, modelo: string, total: number, error = "") =>
    consumo.registrarConsumo({ origen: "granja", granjaId, paso: "p", modelo, uso: { totalTokenCount: total }, busqueda: false, consultasBusqueda: 0, duracionMs: 1, error });
  fila("g1", "gemini-3.5-flash-lite", 1000);
  fila("g1", "gemini-3.1-flash-lite-image", 0);
  fila("g1", "Claude · claude-opus-5-5", 500);
  fila("g1", "Astra (Codex · ChatGPT)", 0, "falló");
  fila("g2", "Astra · gpt-6-astra", 300);
  fila(null, "gemini-3.5-flash-lite", 9999);
  const g = consumo.consumoPorGranja();
  assert.deepEqual(Object.keys(g).sort(), ["g1", "g2"]);
  assert.deepEqual(g.g1.gemini, { tokens: 1000, llamadas: 2, errores: 0 });
  assert.deepEqual(g.g1.claude, { tokens: 500, llamadas: 1, errores: 0 });
  assert.deepEqual(g.g1.astra, { tokens: 0, llamadas: 1, errores: 1 });
  assert.equal(g.g1.total, 1500);
  assert.equal(g.g2.astra.tokens, 300);
  assert.equal(consumo.proveedorDeModelo("Claude · x"), "claude");
});
