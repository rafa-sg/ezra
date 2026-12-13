import assert from "node:assert/strict";
import test from "node:test";
import type { Medio } from "../src/lib/granjas/medios";
import {
  ideaForClip,
  originalIdeas,
  storyClips,
  storyDuration,
  storySchema,
} from "../src/lib/radar/story-model";
import { validateStoryClip } from "../src/lib/radar/story-render";

function media(name: string, patch: Partial<Medio> = {}): Medio {
  return {
    id: crypto.randomUUID(),
    nombre: name,
    sha256: name,
    archivo: name + ".mp4",
    mime: "video/mp4",
    permiso: { tipo: "propio", autor: "", constancia: "" },
    licencia: "Propio",
    procedencia: { origen: "subida", nota: "" },
    bytes: 10,
    duracion: 10,
    ancho: 720,
    alto: 1280,
    creado: "",
    generado: false,
    ...patch,
  };
}

test("la sugerencia prioriza clips con permiso menos usados y respeta clips de un segundo", () => {
  const fresh = media("Breve", { duracion: 1.8 });
  const old = media("Largo");
  const library = [
    old,
    media("Sin derechos", { permiso: null }),
    media("Incompleto", { permiso: { tipo: "autorizado", autor: "A", constancia: "" } }),
    media("Montaje", {
      permiso: null,
      procedencia: { origen: "render", nota: "", fuentes: ["Largo", "Largo"] },
    }),
    fresh,
  ];
  const clips = storyClips(library);
  assert.deepEqual(
    clips.map((c) => [c.name, c.uses]),
    [
      ["Breve", 0],
      ["Largo", 1],
    ],
  );
  const story = storySchema.parse(ideaForClip(clips[0]));
  assert.equal(storyDuration(story), 1);
  assert.equal(story.clipId, fresh.id);
  assert.doesNotThrow(() => validateStoryClip(story, fresh));
  assert.throws(() => validateStoryClip({ ...story, offset: 1 }, fresh), /duración/);
  assert.throws(() => validateStoryClip(story, library[1]), /permiso/);
});

test("las ideas originales se pueden editar y exportar sin un nicho, clip o servicio externo", () => {
  for (const idea of originalIdeas) assert.ok(storySchema.safeParse(idea).success);
  assert.equal(storySchema.safeParse({ ...originalIdeas[0], scenes: [] }).success, false);
});
