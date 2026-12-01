import test, { before } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import sharp from "sharp";
import JSZip from "jszip";
process.env.EZRA_DATA_DIR = path.resolve(`work/post-workflow-test-${process.pid}-${Date.now()}`);
let workflow: typeof import("../src/lib/granjas/post-workflow");
let model: typeof import("../src/lib/granjas/post-workflow-model");
let mediaId: string;
before(async () => {
  workflow = await import("../src/lib/granjas/post-workflow");
  model = await import("../src/lib/granjas/post-workflow-model");
  const media = await import("../src/lib/granjas/medios");
  const bytes = await sharp({
    create: { width: 400, height: 400, channels: 3, background: "#002f4b" },
  })
    .png()
    .toBuffer();
  mediaId = (
    await media.guardarMedio(bytes, {
      nombre: "propia.png",
      procedencia: { origen: "subida", nota: "Fixture" },
      licencia: "Foto propia de prueba",
      generado: false,
    })
  ).id;
});
test("post workflow: persistence, isolation, conflicts and photo gate", () => {
  const draft = model.postDraftSchema.parse({ title: "Mi destino" });
  const result = workflow.savePostState("alice", {
    room: "post:a",
    revision: 0,
    action: "save",
    draft,
  });
  assert.equal(workflow.readPostState("alice", "post:a").draft.title, "Mi destino");
  assert.equal(workflow.readPostState("bob", "post:a").revision, 0);
  assert.equal(workflow.readPostState("alice", "post:b").revision, 0);
  assert.throws(
    () => workflow.savePostState("alice", { room: "post:a", revision: 0, action: "save", draft }),
    /otra ventana/,
  );
  assert.throws(
    () =>
      workflow.savePostState("alice", {
        room: "post:a",
        revision: result.revision,
        action: "save",
        draft: { ...draft, phase: 2 },
      }),
    /foto/,
  );
});
test("post workflow: approval, export, invalidation and preference reuse", async () => {
  const draft = model.postDraftSchema.parse({
    title: "Descubre El Salvador",
    brand: "@spotmi.sv",
    caption: "Texto verificado",
    mediaId,
    photoConfirmed: true,
    style: "announcement",
    channel: "whatsapp",
    phase: 4,
  });
  const request = {
    room: "post:approved",
    revision: 0,
    action: "approve",
    draft,
    reason: "Prefiero título abajo y foto visible",
  };
  const saved = workflow.savePostState("alice", { ...request, action: "save" });
  const approved = workflow.savePostState("alice", { ...request, revision: saved.revision });
  assert.equal(approved.draft.phase, 5);
  assert.equal(approved.decisions.length, 1);
  const zip = await JSZip.loadAsync(
    await workflow.exportPost("alice", request.room, approved.revision),
  );
  const png = await zip.file("whatsapp.png")!.async("nodebuffer");
  assert.equal((await sharp(png).metadata()).height, 1920);
  assert.equal(await zip.file("texto.txt")!.async("string"), draft.caption);
  const changed = workflow.savePostState("alice", {
    ...request,
    action: "save",
    revision: approved.revision,
    draft: { ...draft, caption: "Texto editado" },
  });
  assert.equal(changed.approvedHash, null);
  await assert.rejects(workflow.exportPost("alice", request.room, changed.revision), /aprueba/);
  const next = workflow.savePostState("alice", {
    ...request,
    action: "new",
    revision: changed.revision,
  });
  assert.equal(next.draft.style, "announcement");
  assert.equal(next.draft.channel, "whatsapp");
  assert.equal(next.draft.mediaId, null);
  assert.equal(next.approvedHash, null);
});
test("post workflow: a reference edit invalidates approval; phase-only changes preserve it", () => {
  const draft = model.postDraftSchema.parse({
    title: "Título",
    caption: "Texto",
    brand: "Marca",
    mediaId,
    photoConfirmed: true,
    phase: 4,
  });
  const request = {
    room: "post:reference",
    revision: 0,
    action: "approve",
    draft,
    reason: "Foto limpia",
  };
  const saved = workflow.savePostState("alice", { ...request, action: "save" });
  const approved = workflow.savePostState("alice", { ...request, revision: saved.revision });
  const revisiting = workflow.savePostState("alice", {
    ...request,
    action: "save",
    revision: approved.revision,
    draft,
  });
  assert.equal(revisiting.approvedHash, approved.approvedHash);
  const changed = workflow.savePostState("alice", {
    ...request,
    action: "save",
    revision: revisiting.revision,
    draft: { ...draft, references: [{ url: "https://example.com/", note: "Nuevo gancho" }] },
  });
  assert.equal(changed.approvedHash, null);
});

test("post workflow: cannot approve an unsaved or edited design", () => {
  const draft = model.postDraftSchema.parse({
    title: "Otro título",
    caption: "Texto",
    brand: "Marca",
    mediaId,
    photoConfirmed: true,
    phase: 4,
  });
  const request = { room: "post:unsaved", revision: 0, action: "approve", draft, reason: "Claro" };
  assert.throws(() => workflow.savePostState("alice", request), /Guarda el diseño/);
  const saved = workflow.savePostState("alice", { ...request, action: "save" });
  assert.throws(
    () =>
      workflow.savePostState("alice", {
        ...request,
        revision: saved.revision,
        draft: { ...draft, title: "Cambio sin revisión" },
      }),
    /Guarda el diseño/,
  );
});

test("post history: approved snapshots survive a new post and remain private", async () => {
  const draft = model.postDraftSchema.parse({
    title: "Entrega que se conserva",
    caption: "Texto original",
    brand: "Spotmi",
    mediaId,
    photoConfirmed: true,
    phase: 4,
  });
  const room = "post:🏝️ historial";
  const saved = workflow.savePostState("alice", { room, revision: 0, action: "save", draft });
  const approved = workflow.savePostState("alice", {
    room,
    revision: saved.revision,
    action: "approve",
    draft,
    reason: "Título corto",
  });
  const [delivery] = workflow.postHistory("alice", room);
  assert.equal(delivery.draft.caption, draft.caption);
  assert.equal(workflow.postHistory("bob", room).length, 0);
  workflow.savePostState("alice", {
    room,
    revision: approved.revision,
    action: "new",
    draft: approved.draft,
  });
  assert.equal(workflow.readPostState("alice", room).draft.title, "");
  const zip = await JSZip.loadAsync(await workflow.exportPostDelivery("alice", room, delivery.id));
  assert.equal(await zip.file("texto.txt")!.async("string"), "Texto original");
  const manifest = JSON.parse(await zip.file("fuentes-y-revision.json")!.async("string"));
  assert.equal(manifest.photo.license, "Foto propia de prueba");
  assert.throws(() => workflow.readPostDelivery("bob", room, delivery.id), /no encontrada/);
  assert.equal(workflow.postHistory("alice", room).length, 1);
});

test("post rooms: migrate legacy draft and history without deleting or overwriting", () => {
  const legacyRoom = "post:Nombre original";
  const room = `farm:${crypto.randomUUID()}`;
  const draft = model.postDraftSchema.parse({
    title: "Mi post guardado",
    caption: "Texto",
    brand: "Spotmi",
    mediaId,
    photoConfirmed: true,
    phase: 4,
  });
  const saved = workflow.savePostState("alice", {
    room: legacyRoom,
    revision: 0,
    action: "save",
    draft,
  });
  workflow.savePostState("alice", {
    room: legacyRoom,
    revision: saved.revision,
    action: "approve",
    draft,
    reason: "Se ve la foto",
  });
  const request = { room, legacyRoom, revision: 0, action: "migrate", draft: {} };
  const migrated = workflow.savePostState("alice", request);
  assert.equal(migrated.draft.title, "Mi post guardado");
  assert.equal(workflow.readPostState("alice", legacyRoom).draft.title, "Mi post guardado");
  assert.equal(workflow.postHistory("alice", room).length, 1);
  assert.equal(workflow.savePostState("alice", request).revision, migrated.revision);
  assert.equal(workflow.savePostState("bob", request).revision, 0);
});

test("post procedure: crop changes invalidate approval and default crop preserves old hashes", async () => {
  const draft = model.postDraftSchema.parse({ title: "Mi destino", caption: "Un recorrido", brand: "@spotmi.sv", mediaId, photoConfirmed: true, phase: 4 });
  const { crop: _crop, phase: _phase, ...legacy } = draft;
  void _crop; void _phase;
  const { createHash } = await import("node:crypto");
  assert.equal(workflow.postHash(draft), createHash("sha256").update(JSON.stringify(legacy)).digest("hex"));
  const first = workflow.savePostState("crop-user", { room: "post:crop", revision: 0, action: "save", draft });
  const approved = workflow.savePostState("crop-user", { room: "post:crop", revision: first.revision, action: "approve", draft, reason: "Buen encuadre" });
  const changed = workflow.savePostState("crop-user", { room: "post:crop", revision: approved.revision, action: "save", draft: { ...approved.draft, phase: 3, crop: { x: 0, y: 100, zoom: 2 } } });
  assert.equal(changed.approvedHash, null);
  const output = await workflow.renderPost(changed.draft);
  const info = await sharp(output).metadata();
  assert.equal(info.width, 1080); assert.equal(info.height, 1350);
  assert.deepEqual(workflow.postCropRegion(1000, 500, 0.8, { x: 100, y: 100, zoom: 2 }), { left: 800, top: 250, width: 200, height: 250 });
});

test("post procedure: requesting a change saves the reason and returns the reviewed version to editing", () => {
  const draft = model.postDraftSchema.parse({ title: "Mi destino", caption: "Un recorrido", brand: "@spotmi.sv", mediaId, photoConfirmed: true, phase: 4 });
  const saved = workflow.savePostState("review-user", { room: "post:review", revision: 0, action: "save", draft });
  assert.throws(() => workflow.savePostState("review-user", { room: "post:review", revision: saved.revision, action: "request_changes", draft, reason: "" }), /Describe/);
  const edited = workflow.savePostState("review-user", { room: "post:review", revision: saved.revision, action: "request_changes", draft, reason: "No cortes el rostro y acorta el título" });
  assert.equal(edited.draft.phase, 3);
  assert.equal(edited.changeRequests[0].reason, "No cortes el rostro y acorta el título");
  assert.equal(edited.approvedHash, null);
  assert.throws(() => workflow.savePostState("review-user", { room: "post:review", revision: saved.revision, action: "request_changes", draft, reason: "Otra mejora" }), /otra ventana/);
});
