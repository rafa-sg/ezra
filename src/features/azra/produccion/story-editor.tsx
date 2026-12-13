"use client";
import { useEffect, useState } from "react";
import {
  ideaForClip,
  originalIdeas,
  settings,
  storyDuration,
  storySchema,
  storyStyles,
  type Story,
  type StoryClip,
} from "@/lib/radar/story-model";
import { pedir } from "../granjas/cliente";
import "./story-editor.css";

const endpoint = "/api/radar/historias";
const blankScene: Story["scenes"][number] = { text: "", seconds: 3, setting: "room" };
const emptyStory: Story = {
  title: "",
  style: "cartoon",
  scenes: [blankScene],
  clipId: null,
  offset: 0,
};
type Library = { clips: StoryClip[]; story: Story | null; revision: number };
const networks = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
};
const messageOf = (e: unknown) =>
  e instanceof Error ? e.message : "No se pudo completar la acción.";

function sceneCaptions(story: Story) {
  let end = 0;
  const timestamp = (seconds: number) => new Date(seconds * 1000).toISOString().slice(11, 23);
  const cues = story.scenes.map((scene) => {
    const start = end;
    end += scene.seconds;
    const text = scene.text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replace(/\s+/g, " ");
    return timestamp(start) + " --> " + timestamp(end) + "\n" + text;
  });
  return "data:text/vtt;charset=utf-8," + encodeURIComponent("WEBVTT\n\n" + cues.join("\n\n"));
}

export function StoryEditor({ onReview }: { onReview?: (id: string) => void }) {
  const [story, setStory] = useState<Story>(emptyStory);
  const [clips, setClips] = useState<StoryClip[]>([]);
  const [revision, setRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [media, setMedia] = useState("");
  const [review, setReview] = useState("");
  const [channels, setChannels] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [origin, setOrigin] = useState("");
  const [author, setAuthor] = useState("");
  const [proof, setProof] = useState("");
  const [undo, setUndo] = useState<Story | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    pedir<Library>(endpoint, undefined, { signal: controller.signal })
      .then((data) => {
        setClips(data.clips);
        setRevision(data.revision);
        setStory(data.story ?? emptyStory);
        setReady(true);
        setMessage("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) setMessage(messageOf(e));
      });
    return () => controller.abort();
  }, [attempt]);

  const selected = clips.find((clip) => clip.id === story.clipId);
  const duration = storyDuration(story);
  const tooLong = selected && story.offset + duration > selected.seconds;
  const valid = storySchema.safeParse(story).success;
  function edit(next: Story) {
    setStory(next);
    setMedia("");
    setReview("");
    setMessage("");
  }
  function sceneEdit(index: number, patch: Partial<Story["scenes"][number]>) {
    edit({ ...story, scenes: story.scenes.map((s, i) => (i === index ? { ...s, ...patch } : s)) });
  }
  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    setMessage("");
    try {
      await work();
    } catch (error) {
      setMessage(messageOf(error));
    } finally {
      setBusy("");
    }
  }
  function chooseIdea(idea: Story) {
    setUndo(story);
    edit(idea);
  }
  async function upload() {
    if (!file || !origin) return;
    if (file.size > 200 * 1024 * 1024) throw new Error("Elegí un archivo de hasta 200 MB.");
    const form = new FormData();
    form.set("archivo", file);
    form.set("permiso_tipo", origin);
    form.set("permiso_autor", origin === "autorizado" ? author : "");
    form.set("permiso_constancia", origin === "autorizado" ? proof : "");
    const response = await fetch("/api/granjas/medios", { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudo guardar el clip.");
    const library = await pedir<Library>(endpoint);
    setClips(library.clips);
    if (!library.clips.some((c) => c.id === data.medio.id))
      throw new Error(
        "El archivo se guardó, pero hace falta un video reproducible de al menos un segundo.",
      );
    edit({ ...story, clipId: data.medio.id, offset: 0 });
    setMessage("Clip agregado. Ajustá las escenas al fragmento que querés usar.");
  }
  return (
    <section className="ez-lab-panel story-editor" aria-label="Historias animadas">
      <header>
        <h2>Historias animadas</h2>
        <p>Escribí una historia de cualquier tema o empezá con una idea de Ezra.</p>
      </header>
      {!ready &&
        (message ? (
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Volver a cargar
          </button>
        ) : (
          <p>Cargando tu borrador…</p>
        ))}
      <fieldset disabled={!ready || !!busy}>
        <details>
          <summary>Sugerime qué subir</summary>
          {clips[0] && (
            <div>
              <p>
                Entre los videos con permiso, «{clips[0].name}» aparece en {clips[0].uses} montajes
                de tu biblioteca. Ezra prioriza los menos usados.
              </p>
              <button type="button" onClick={() => chooseIdea(ideaForClip(clips[0]))}>
                Crear una versión de este clip
              </button>
            </div>
          )}
          <p>
            {clips.length
              ? "También podés partir de una historia original."
              : "Todavía no hay clips con permiso en tu biblioteca. Podés editar una de estas ideas originales."}
          </p>
          <div className="story-actions">
            {originalIdeas.map((idea) => (
              <button type="button" key={idea.title} onClick={() => chooseIdea(idea)}>
                {idea.title}
              </button>
            ))}
          </div>
          {undo && (
            <button
              type="button"
              onClick={() => {
                edit(undo);
                setUndo(null);
              }}
            >
              Recuperar mi historia anterior
            </button>
          )}
        </details>
        <label>
          Título de la historia
          <input
            maxLength={100}
            value={story.title}
            onChange={(e) => edit({ ...story, title: e.target.value })}
          />
        </label>
        <div className="story-pair">
          <label>
            Animación
            <select
              value={story.style}
              onChange={(e) => edit({ ...story, style: e.target.value as Story["style"] })}
            >
              {Object.entries(storyStyles).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fondo
            <select
              value={story.clipId ?? ""}
              onChange={(e) => edit({ ...story, clipId: e.target.value || null, offset: 0 })}
            >
              <option value="">Ilustraciones de Ezra</option>
              {clips.map((clip) => (
                <option value={clip.id} key={clip.id}>
                  {clip.name} · {clip.seconds} s
                </option>
              ))}
            </select>
          </label>
        </div>
        {selected && (
          <div>
            <video
              controls
              preload="metadata"
              playsInline
              src={"/api/granjas/medios/" + selected.id}
              muted
              aria-label="Clip original"
            />
            <label>
              Empezar el clip en el segundo
              <input
                type="number"
                min={0}
                max={selected.seconds - 1}
                step={1}
                value={story.offset}
                onChange={(e) => edit({ ...story, offset: Number(e.target.value) })}
              />
            </label>
          </div>
        )}
        <details>
          <summary>Agregar un clip a mi biblioteca</summary>
          <label>
            Video
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <label>
            Derecho de uso
            <select value={origin} onChange={(e) => setOrigin(e.target.value)}>
              <option value="">Elegí el origen</option>
              <option value="propio">Lo grabé yo</option>
              <option value="autorizado">Tengo permiso del autor</option>
            </select>
          </label>
          {origin === "autorizado" && (
            <>
              <label>
                Autor
                <input maxLength={200} value={author} onChange={(e) => setAuthor(e.target.value)} />
              </label>
              <label>
                Dónde consta el permiso
                <input maxLength={500} value={proof} onChange={(e) => setProof(e.target.value)} />
              </label>
            </>
          )}
          <button
            type="button"
            disabled={
              !file || !origin || (origin === "autorizado" && (!author.trim() || !proof.trim()))
            }
            onClick={() => run("Guardando el clip…", upload)}
          >
            Guardar y usar clip
          </button>
        </details>
        {story.scenes.map((scene, i) => (
          <div className="story-scene" key={i}>
            <label>
              Escena {i + 1}
              <textarea
                maxLength={100}
                rows={2}
                value={scene.text}
                placeholder="¿Qué pasa en este momento?"
                onChange={(e) => sceneEdit(i, { text: e.target.value })}
              />
            </label>
            <div className="story-actions">
              <label>
                Segundos
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={scene.seconds}
                  onChange={(e) => sceneEdit(i, { seconds: Number(e.target.value) })}
                />
              </label>
              {!story.clipId && story.style !== "kinetic" && (
                <label>
                  Escenario
                  <select
                    value={scene.setting}
                    onChange={(e) =>
                      sceneEdit(i, { setting: e.target.value as typeof scene.setting })
                    }
                  >
                    {Object.entries(settings).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {story.scenes.length > 1 && (
                <button
                  type="button"
                  aria-label={"Quitar escena " + (i + 1)}
                  onClick={() => edit({ ...story, scenes: story.scenes.filter((_, n) => n !== i) })}
                >
                  Quitar
                </button>
              )}
            </div>
          </div>
        ))}
        <button
          type="button"
          disabled={story.scenes.length >= 12}
          onClick={() => edit({ ...story, scenes: [...story.scenes, { ...blankScene }] })}
        >
          Agregar escena
        </button>
        <p>
          {duration} s · Formato vertical 9:16 ·{" "}
          {selected ? "Conserva el audio disponible del fragmento." : "Ilustración sin audio."}
        </p>
        {tooLong && (
          <p role="alert">
            El fragmento excede los {selected.seconds} segundos del clip. Acortá las escenas o
            cambiá el inicio.
          </p>
        )}
        <div className="story-actions">
          <button
            type="button"
            disabled={!valid}
            onClick={() =>
              run("Guardando…", async () => {
                const response = await fetch(endpoint, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ revision, story }),
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "No se pudo guardar la historia.");
                setRevision(data.revision);
                setMessage("Borrador guardado en tu cuenta.");
              })
            }
          >
            Guardar borrador
          </button>
          <button
            type="button"
            className="ep-boton ep-primario"
            disabled={!valid || !!tooLong}
            onClick={() =>
              run("Creando el video en esta computadora…", async () => {
                const result = await pedir<{ id: string }>(endpoint, story);
                setMedia(result.id);
                setReview("");
                setMessage("Video listo. Podés verlo antes de enviarlo a revisión.");
                const library = await pedir<Library>(endpoint);
                setClips(library.clips);
              })
            }
          >
            Crear video
          </button>
        </div>
        {media && (
          <div className="story-result">
            <video
              controls
              playsInline
              src={"/api/granjas/medios/" + media}
              aria-label="Historia terminada"
            >
              <track
                kind="captions"
                srcLang="es"
                label="Texto de las escenas"
                src={sceneCaptions(story)}
              />
            </video>
            <a
              href={
                "/api/granjas/medios/" + media + "?descargar=" + encodeURIComponent(story.title)
              }
            >
              Descargar MP4
            </a>
            <fieldset disabled={!!review}>
              <legend>Redes para revisión</legend>
              <div className="story-actions">
                {Object.entries(networks).map(([id, name]) => (
                  <label className="story-check" key={id}>
                    <input
                      type="checkbox"
                      checked={channels.includes(id)}
                      onChange={(e) =>
                        setChannels(
                          e.target.checked ? [...channels, id] : channels.filter((n) => n !== id),
                        )
                      }
                    />
                    {name}
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={!channels.length}
                onClick={() =>
                  run("Enviando a revisión…", async () => {
                    const result = await pedir<{ granjaId: string }>("/api/radar/enviar", {
                      medioId: media,
                      texto: story.title,
                      canales: channels,
                    });
                    setReview(result.granjaId);
                    setMessage("Historia enviada a revisión.");
                  })
                }
              >
                Enviar a revisión
              </button>
            </fieldset>
            {review && onReview && (
              <button type="button" onClick={() => onReview(review)}>
                Abrir revisión
              </button>
            )}
          </div>
        )}
      </fieldset>
      <p role="status" aria-live="polite">
        {busy || message}
      </p>
    </section>
  );
}
