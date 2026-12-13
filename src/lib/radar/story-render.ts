import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ejecutar,
  guardarMedio,
  herramientasVideo,
  leerMedio,
  rutaMedio,
  sondear,
  type Medio,
} from "../granjas/medios";
import { WorkflowError } from "../workflow";
import { storyBackdrop, storyCaption, storyCharacter } from "./story-art";
import { eligibleClip, storyDuration, type Story } from "./story-model";

export function validateStoryClip(story: Story, clip: Medio) {
  if (!eligibleClip(clip))
    throw new WorkflowError("Elegí un clip propio o con permiso registrado.", 422);
  if (story.offset + storyDuration(story) > clip.duracion!)
    throw new WorkflowError(
      "El fragmento supera la duración del clip. Acortá las escenas o cambiá el inicio.",
      422,
    );
}

function camera(style: Story["style"], index: number, frames: number) {
  if (style === "kinetic")
    return "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280";
  const zoom =
    style === "cartoon" ? (index % 2 ? "1.18+0.09" : "1+0.09") + "*on/" + frames : "1.14";
  const x = style === "cartoon" ? "iw/2-iw/zoom/2" : "(iw-iw/zoom)*on/" + frames;
  return (
    "scale=960:1708:force_original_aspect_ratio=increase,crop=960:1708,zoompan=z='" +
    zoom +
    "':x='" +
    x +
    "':y='ih/2-ih/zoom/2':d=1:s=720x1280:fps=24"
  );
}

export async function renderStory(story: Story) {
  const clip = story.clipId ? leerMedio(story.clipId) : null;
  if (clip) validateStoryClip(story, clip);
  const { ffmpeg, ffprobe } = await herramientasVideo();
  if (!ffmpeg || !ffprobe)
    throw new WorkflowError(
      "Instalá FFmpeg y FFprobe para exportar historias en esta computadora.",
      503,
    );
  const folder = await mkdtemp(path.join(tmpdir(), "ezra-story-"));
  const total = storyDuration(story);
  try {
    let start = story.offset;
    const segments = [];
    for (const [i, scene] of story.scenes.entries()) {
      const caption = path.join(folder, "caption.png");
      await writeFile(caption, await storyCaption(scene.text, story.style));
      let input: string[];
      if (clip) input = ["-ss", String(start), "-i", rutaMedio(clip)];
      else {
        const background = path.join(folder, "background.png");
        await writeFile(background, await storyBackdrop(story.style, scene.setting));
        input = ["-loop", "1", "-framerate", "24", "-i", background];
      }
      const y = story.style === "kinetic" ? "(H-h)/2+max(0,1-t*4)*190" : "H*0.75-h/2";
      const frames = scene.seconds * 24;
      const illustration = !clip && story.style === "cartoon";
      const characterInput: string[] = [];
      if (illustration) {
        const actor = path.join(folder, "actor.png");
        await writeFile(actor, await storyCharacter(i));
        characterInput.push("-i", actor);
      }
      const composition = illustration
        ? "[0:v][2:v]overlay=x='" +
          (i % 2 ? 45 : -45) +
          "+14*sin(t*2)':y='5*cos(t*4)'[illustration];[illustration]"
        : "[0:v]";
      const filter =
        composition +
        "fps=24," +
        camera(story.style, i, frames) +
        ",setsar=1[base];[base][1:v]overlay=x=(W-w)/2:y='" +
        y +
        "',format=yuv420p[v]";
      const name = "scene-" + i + ".mp4";
      await ejecutar(
        ffmpeg,
        [
          "-v",
          "error",
          ...input,
          "-i",
          caption,
          ...characterInput,
          "-filter_complex",
          filter,
          "-map",
          "[v]",
          "-an",
          "-t",
          String(scene.seconds),
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-threads",
          "2",
          path.join(folder, name),
        ],
        90_000,
      );
      segments.push("file '" + name + "'");
      start += scene.seconds;
    }
    const manifest = path.join(folder, "scenes.txt");
    await writeFile(manifest, segments.join("\n"));
    const output = path.join(folder, "story.mp4");
    const audio = clip
      ? [
          "-ss",
          String(story.offset),
          "-i",
          rutaMedio(clip),
          "-map",
          "0:v",
          "-map",
          "1:a:0?",
          "-c:a",
          "aac",
        ]
      : ["-map", "0:v"];
    await ejecutar(
      ffmpeg,
      [
        "-v",
        "error",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        manifest,
        ...audio,
        "-c:v",
        "copy",
        "-t",
        String(total),
        "-movflags",
        "+faststart",
        output,
      ],
      90_000,
    );
    const probe = await sondear(output);
    if (
      probe.ancho !== 720 ||
      probe.alto !== 1280 ||
      Math.abs((probe.duracion ?? 0) - total) > 0.15
    )
      throw new WorkflowError(
        "No se pudo verificar el video completo. Revisá el archivo de origen.",
        422,
      );
    return await guardarMedio(await readFile(output), {
      nombre: story.title + ".mp4",
      generado: clip?.generado ?? false,
      licencia: clip?.licencia || "Ilustración y montaje locales de Ezra",
      procedencia: {
        origen: "render",
        herramienta: "ffmpeg",
        fuentes: clip ? [clip.sha256] : [],
        nota: "Historia del Laboratorio · " + story.style,
      },
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
