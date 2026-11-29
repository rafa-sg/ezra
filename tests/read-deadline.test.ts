import test from "node:test";
import assert from "node:assert/strict";
import { withDeadline } from "../src/lib/deadline";
import { readRequest } from "../src/lib/read-request";
import { inFlight } from "../src/lib/in-flight";

test("un perfil bloqueado vence, libera la lectura compartida y una respuesta tardía no autoriza", async () => {
  const share = inFlight<string, string>();
  let finish!: (value: string) => void;
  const remote = new Promise<string>(resolve => { finish = resolve; });
  const first = share("user", () => withDeadline(remote, 10, "perfil sin respuesta"));
  const second = share("user", async () => "no debe ejecutarse");
  assert.equal(first, second);
  await assert.rejects(first, /perfil sin respuesta/);
  assert.equal(await share("user", async () => "verificado de nuevo"), "verificado de nuevo");
  finish("respuesta antigua");
  await assert.rejects(second, /perfil sin respuesta/);
});

test("una lectura detenida se aborta y permite reintentar sin dejar carga infinita", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let signal!: AbortSignal;
  globalThis.fetch = async (_url, init) => {
    signal = init!.signal!;
    return new Promise<Response>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  };
  await assert.rejects(readRequest("/fixture", r => r.json(), {}, 10), /lectura tardó demasiado/);
  assert.equal(signal.aborted, true);
  globalThis.fetch = async () => Response.json({ ok: true });
  assert.deepEqual(await readRequest("/fixture", r => r.json()), { ok: true });
});

test("cancelar al desmontar no se convierte en un error de tiempo agotado", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (_url, init) => new Promise<Response>((_resolve, reject) => {
    init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true });
  });
  const controller = new AbortController();
  const read = readRequest("/fixture", r => r.json(), { signal: controller.signal }, 100);
  controller.abort();
  await assert.rejects(read, { name: "AbortError" });
});

test("el límite también cubre el cuerpo, aunque el parser capture el aborto", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (_url, init) => ({
    json: () => new Promise((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true })),
  }) as Response;
  await assert.rejects(readRequest("/fixture", r => r.json().catch(() => ({})), {}, 10), /lectura tardó demasiado/);
});
