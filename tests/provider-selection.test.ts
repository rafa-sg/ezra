import test from "node:test";
import assert from "node:assert/strict";
import {
  requestText,
  runApiSelection,
  apiReady,
  type ApiProvider,
} from "../src/lib/produccion/text-generation";
import { WorkflowError } from "../src/lib/workflow";
import { clasificarErrorGemini } from "../src/lib/ia/errores";
import { leerJson, renovarYoutube, youtubeApi } from "../src/lib/granjas/adaptadores";
import { videoProjectDraftSchema, productionBrief } from "../src/lib/radar/project-model";
import { construirEncargo, crearEncargo } from "../src/lib/produccion/modelo";

const delivery = { texto: "Borrador", busquedaHtml: "" };
test("automatic uses the second enabled provider after an upstream quota limit and records its identity", async () => {
  const calls: ApiProvider[] = [];
  const result = await runApiSelection(
    "auto",
    async (p) => {
      calls.push(p);
      if (p === "gemini") throw clasificarErrorGemini({ status: 429 }, false);
      return delivery;
    },
    () => true,
  );
  assert.deepEqual(calls, ["gemini", "anthropic"]);
  assert.equal(result.provider, "anthropic");
});
test("manual selection, local budget failures and rejected requests never fall back", async () => {
  for (const [selection, error] of [
    ["auto", new WorkflowError("presupuesto agotado", 429)],
    [
      "auto",
      clasificarErrorGemini({ status: 400, message: "invalid network timeout setting" }, false),
    ],
    ["auto", clasificarErrorGemini({ status: 403 }, false)],
    ["gemini", clasificarErrorGemini({ status: 503 }, false)],
  ] as const) {
    let calls = 0;
    await assert.rejects(
      runApiSelection(
        selection,
        async () => {
          calls++;
          throw error;
        },
        () => true,
      ),
    );
    assert.equal(calls, 1);
  }
  await assert.rejects(
    runApiSelection(
      "auto",
      async () => {
        assert.fail();
      },
      () => false,
    ),
    /Configura/,
  );
});
test("API dispatch uses the intended endpoint and credentials and drops raw upstream errors", async (t) => {
  for (const [provider, prefix] of [
    ["anthropic", "ANTHROPIC"],
    ["openai", "OPENAI"],
  ] as const) {
    const env = {
      ...process.env,
      [prefix + "_MODEL"]: "fixture-model",
      [prefix + "_API_KEY"]: "fixture-key",
      ["EZRA_" + prefix + "_API"]: "1",
    };
    t.mock.property(process, "env", env);
    assert.equal(apiReady(provider), true);
    const result = await requestText(provider, "Brief", async (url, init) => {
      assert.equal(
        String(url),
        provider === "anthropic"
          ? "https://api.anthropic.com/v1/messages"
          : "https://api.openai.com/v1/chat/completions",
      );
      const headers = new Headers(init?.headers);
      assert.equal(
        provider === "anthropic" ? headers.get("x-api-key") : headers.get("authorization"),
        provider === "anthropic" ? "fixture-key" : "Bearer fixture-key",
      );
      const body = JSON.parse(String(init?.body));
      assert.equal(body.model, "fixture-model");
      assert.equal(body.messages.at(-1).content, "Brief");
      return Response.json(
        provider === "anthropic"
          ? { stop_reason: "end_turn", content: [{ type: "text", text: "Borrador" }] }
          : { choices: [{ finish_reason: "stop", message: { content: "Borrador" } }] },
      );
    });
    assert.deepEqual(result, delivery);
    for (const [status, count] of [
      [400, 1],
      [401, 1],
      [403, 1],
      [429, 2],
      [503, 2],
    ]) {
      const calls: ApiProvider[] = [];
      const attempt = runApiSelection(
        "auto",
        async (p) => {
          calls.push(p);
          if (calls.length === 2) return delivery;
          return requestText(provider, "Brief", async () =>
            Response.json({ error: { message: "sensitive-remote-value" } }, { status }),
          );
        },
        (p) => p !== "gemini",
      );
      if (count === 1)
        await assert.rejects(
          attempt,
          (e: Error) =>
            e.message.includes(String(status)) && !e.message.includes("sensitive-remote-value"),
        );
      else await attempt;
      assert.equal(calls.length, count);
    }
    await assert.rejects(
      requestText(provider, "Brief", async () =>
        Response.json({
          choices: [{ finish_reason: "content_filter", message: { content: null } }],
        }),
      ),
      /entrega completa/,
    );
    process.env["EZRA_" + prefix + "_API"] = "0";
    await assert.rejects(
      requestText(provider, "Brief", async () => {
        assert.fail();
      }),
      /habilita/,
    );
    t.mock.restoreAll();
  }
});
test("YouTube errors identify OAuth, search or video lookup without copying provider text", async () => {
  await assert.rejects(
    renovarYoutube(
      { acceso: "expired", refresco: "example", expiraAcceso: "2000-01-01T00:00:00Z" },
      async () =>
        Response.json({ error: "invalid_grant", error_description: "sensitive" }, { status: 400 }),
    ),
    (e: Error) =>
      e.message.includes("autorización OAuth · HTTP 400 · invalid_grant") &&
      !e.message.includes("sensitive"),
  );
  for (const [resource, stage] of [
    ["search", "búsqueda"],
    ["videos", "detalle de videos"],
  ]) {
    await assert.rejects(
      leerJson(
        async () =>
          Response.json(
            { error: { message: "sensitive", errors: [{ reason: "sensitive" }] } },
            { status: 400 },
          ),
        youtubeApi + "/" + resource + "?q=private",
      ),
      (e: Error) =>
        e.message.includes(stage + " · HTTP 400") && !/sensitive|private/.test(e.message),
    );
  }
});
test("manual exports contain the brief, sources and media references, and older projects retain their local provider", () => {
  const job = crearEncargo({
    titulo: "Prueba",
    agente: "guion",
    proveedor: "auto",
    canales: ["youtube"],
    encargo: "Incluye contexto",
    resultado: "",
    fechaPrevista: "",
    fuentes: [
      { url: "https://example.org/ref", nombre: "Ficha", imagen: "", nota: "Fuente propia" },
    ],
  });
  assert.match(construirEncargo(job), /Incluye contexto[\s\S]*example.org\/ref/);
  const draft = videoProjectDraftSchema.parse({
    title: "Guion",
    script: {
      titulo: "Guion",
      gancho0a3s: "Inicio",
      duracionTotalSegundos: 5,
      escenas: [{ numero: 1, segundos: 5, narracion: "Narrar", promptVisual: "Acción" }],
    },
    character: { mediaIds: [job.id] },
    sceneMedia: [null],
  });
  assert.equal(draft.provider, "claude");
  assert.equal(videoProjectDraftSchema.parse({ ...draft, provider: "openai" }).provider, "openai");
  assert.ok(
    productionBrief({ ...draft, prompt: "Instrucción propia" }).includes("Instrucción propia"),
  );
  assert.ok(productionBrief(draft).includes(job.id));
});
