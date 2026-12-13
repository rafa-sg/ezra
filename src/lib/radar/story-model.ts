import { z } from "zod";
import type { Medio } from "../granjas/medios";

export const storyStyles = {
  cartoon: "Cómic ilustrado",
  kinetic: "Texto en movimiento",
  cinema: "Panorámica de cine",
} as const;
export const settings = { room: "Taller", city: "Ciudad", hills: "Montaña" } as const;
export const storySchema = z.object({
  title: z.string().trim().min(1).max(100),
  style: z.enum(["cartoon", "kinetic", "cinema"]),
  scenes: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(100),
        seconds: z.number().int().min(1).max(15),
        setting: z.enum(["room", "city", "hills"]),
      }),
    )
    .min(1)
    .max(12),
  clipId: z.string().uuid().nullable(),
  offset: z.number().finite().min(0).max(86400),
});
export type Story = z.infer<typeof storySchema>;
export type StoryClip = { id: string; name: string; seconds: number; uses: number };
export const storyDuration = (story: Story) =>
  story.scenes.reduce((sum, scene) => sum + scene.seconds, 0);

export function eligibleClip(media: Medio) {
  return (
    media.mime.startsWith("video/") &&
    (media.duracion ?? 0) >= 1 &&
    (media.permiso?.tipo === "propio" ||
      (media.permiso?.tipo === "autorizado" &&
        !!media.permiso.autor.trim() &&
        !!media.permiso.constancia.trim()))
  );
}

/** Prefer clips used least in previous local renders, newest first on ties (library order). */
export function storyClips(library: Medio[]): StoryClip[] {
  const uses = new Map<string, number>();
  for (const media of library) {
    if (media.procedencia.origen !== "render") continue;
    for (const hash of new Set(media.procedencia.fuentes))
      uses.set(hash, (uses.get(hash) ?? 0) + 1);
  }
  return library
    .filter(eligibleClip)
    .map((media) => ({
      id: media.id,
      name: media.nombre,
      seconds: Math.floor(media.duracion!),
      uses: uses.get(media.sha256) ?? 0,
    }))
    .sort((a, b) => a.uses - b.uses);
}

export function ideaForClip(clip: StoryClip): Story {
  const total = Math.min(12, clip.seconds);
  const first = Math.ceil(total / 2);
  const scenes: Story["scenes"] = [{ text: "Mirá de cerca.", seconds: first, setting: "room" }];
  if (total > first)
    scenes.push({ text: "¿Qué detalle viste primero?", seconds: total - first, setting: "room" });
  return {
    title: clip.name.replace(/\.[^.]+$/, "").slice(0, 100) || "Mi clip",
    style: "kinetic",
    scenes,
    clipId: clip.id,
    offset: 0,
  };
}

export const originalIdeas: Story[] = [
  {
    title: "La luz del taller",
    style: "cartoon",
    clipId: null,
    offset: 0,
    scenes: [
      { text: "La última luz del barrio seguía encendida.", seconds: 3, setting: "city" },
      { text: "En el taller, alguien terminaba un regalo.", seconds: 3, setting: "room" },
      { text: "Al amanecer, por fin pudo entregarlo.", seconds: 3, setting: "hills" },
    ],
  },
  {
    title: "El camino de vuelta",
    style: "cinema",
    clipId: null,
    offset: 0,
    scenes: [
      { text: "Salí buscando una vista distinta.", seconds: 3, setting: "city" },
      { text: "Desde arriba, hasta mi calle parecía nueva.", seconds: 4, setting: "hills" },
    ],
  },
];
