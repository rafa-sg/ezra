"use client";
import { useEffect, useState } from "react";
import { pedir } from "../granjas/cliente";
import {
  postChannels,
  postStyles,
  type PostDraft,
  type PostState,
  type PostDelivery,
} from "@/lib/granjas/post-workflow-model";
import "./post-workflow.css";
const phases = ["Reunir publicaciones", "Ver y validar fotos", "Elegir referencias", "Recortar y titular", "Validar y mejorar", "Preparar entrega"];
const responsibilities = [
  { role: "Recolector", execution: "Conectores y selección tuya", task: "Agrega enlaces o consulta imágenes disponibles. El material de fuentes restringidas se adjunta manualmente; no se inventa acceso." },
  { role: "Revisor de imágenes", execution: "Tú decides", task: "Compara las fotos, revisa calidad y permiso de uso y confirma cuál continúa." },
  { role: "Director visual", execution: "Referencias que eliges tú", task: "Guarda ejemplos y explica qué quieres tomar de ellos. Elige una composición; esta fase es opcional." },
  { role: "Editor y redactor", execution: "Recorte y composición local; texto editable por ti", task: "Ajusta encuadre, tamaño, título, marca y texto. Guarda para actualizar la imagen real del post." },
  { role: "Revisor del post", execution: "Aprobación tuya", task: "Comprueba el diseño guardado. Aprueba o registra una mejora para devolverlo a edición." },
  { role: "Preparador de entrega", execution: "Exportación local", task: "Descarga el diseño aprobado, el texto y la procedencia. La publicación sigue siendo manual." },
];
const styleLabels = { photo: "Foto protagonista", guide: "Guía breve", announcement: "Anuncio" };
const channelLabels = {
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp · Estado",
};
export function PostWorkflow({ room, legacyRoom }: { room: string; legacyRoom?: string }) {
  const [history, setHistory] = useState<PostDelivery[]>([]);
  const [source, setSource] = useState("");
  const [account, setAccount] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [search, setSearch] = useState<{
    source: string;
    images: string[];
    message: string;
  } | null>(null);
  const [state, setState] = useState<PostState | null>(null);
  const [draft, setDraft] = useState<PostDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [license, setLicense] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [reason, setReason] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    pedir<{ state: PostState; history: PostDelivery[] }>(
      `/api/granjas/post-workflow?room=${encodeURIComponent(room)}`,
      legacyRoom ? { room, legacyRoom, revision: 0, action: "migrate", draft: {} } : undefined,
      { signal: controller.signal },
    )
      .then((result) => {
        setState(result.state);
        setHistory(result.history);
        setDraft(result.state.draft);
        setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error).message);
      });
    return () => controller.abort();
  }, [room, legacyRoom, retry]);
  function edit(changes: Partial<PostDraft>) {
    setDraft((current) => (current ? { ...current, ...changes } : current));
    setNotice("");
  }
  async function save(next: PostDraft, action: "save" | "approve" | "new" | "request_changes" = "save") {
    if (!state) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await pedir<{ state: PostState; history: PostDelivery[] }>(
        "/api/granjas/post-workflow",
        {
          room,
          revision: state.revision,
          action,
          draft: next,
          reason,
        },
      );
      setState(result.state);
      setHistory(result.history);
      setDraft(result.state.draft);
      setNotice(
        action === "approve" ? "Versión aprobada. Tu preferencia quedó registrada." : action === "request_changes" ? "Mejora registrada. El post volvió a edición." : "Guardado.",
      );
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function upload() {
    if (!file || !license.trim() || !draft) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("archivo", file);
      form.set("licencia", license);
      const response = await fetch("/api/granjas/medios", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo subir la foto.");
      const next = {
        ...draft,
        candidateMediaIds: [...new Set([...draft.candidateMediaIds, result.medio.id as string])],
        mediaId: result.medio.id as string,
        photoConfirmed: false,
      };
      // El archivo se conserva incluso si guardar el borrador encuentra un conflicto.
      setBusy(false);
      edit(next);
      await save(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function sourceImages(image?: string) {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      if (!image) {
        const result = await pedir<{
          search: { source: string; images: string[]; message: string };
        }>("/api/granjas/post-workflow/images", { action: "search", source, account, authorized });
        setSearch(result.search);
      } else {
        const result = await pedir<{ media: { id: string; source: string } }>(
          "/api/granjas/post-workflow/images",
          { action: "import", source, account, authorized, image, license },
        );
        const sources = draft.sources.some((entry) => entry.url === result.media.source)
          ? draft.sources
          : [
              ...draft.sources,
              { url: result.media.source, title: new URL(result.media.source).hostname },
            ];
        const next = {
          ...draft,
          sources,
          candidateMediaIds: [...new Set([...draft.candidateMediaIds, result.media.id])],
          mediaId: result.media.id,
          photoConfirmed: false,
          phase: 1,
        };
        setDraft(next);
        await save(next);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!state || !draft)
    return (
      <div className="pw-root">
        <p role={error ? "alert" : "status"}>{error || "Abriendo tu mesa de trabajo…"}</p>
        {error && (
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            Reintentar
          </button>
        )}
      </div>
    );
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.draft);
  const approved = Boolean(state.approvedHash) && !dirty;
  const phase = draft.phase;
  function addLink(reference: boolean) {
    try {
      const url = new URL(link);
      if (!["http:", "https:"].includes(url.protocol) || !note.trim())
        throw new Error("Escribe un enlace http/https y una descripción.");
      if (reference)
        edit({ references: [...draft!.references, { url: url.href, note: note.trim() }] });
      else edit({ sources: [...draft!.sources, { url: url.href, title: note.trim() }] });
      setLink("");
      setNote("");
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const preview = `/api/granjas/post-workflow?room=${encodeURIComponent(room)}&mode=preview&revision=${state.revision}`;
  return (
    <div className="pw-root">
      <div className="pw-heading">
        <div>
          <h2>Tu granja de posts</h2>
          <p>Una fase a la vez. Tú eliges el material y apruebas el resultado.</p>
        </div>
        <span>{dirty ? "Cambios sin guardar" : `Guardado · versión ${state.revision}`}</span>
      </div>
      <ol className="pw-phases" aria-label="Fases del post">
        {phases.map((name, index) => (
          <li key={name} aria-current={index === phase ? "step" : undefined}>
            <button type="button" disabled={busy || index >= phase} onClick={() => void save({ ...draft, phase: index === 5 ? 3 : index })}>
              <span>{index + 1} · {name}</span><small>{responsibilities[index].role} · {index === phase ? "En esta etapa" : index < phase ? "Volver a revisar" : "Por hacer"}</small>
            </button>
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert" className="pw-message">
          {error}{" "}
          {error.includes("otra ventana") && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Recargar descarta los cambios sin guardar de esta ventana."))
                  setRetry((n) => n + 1);
              }}
            >
              Recargar versión guardada
            </button>
          )}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <fieldset disabled={busy} className="pw-workspace">
        <div className="pw-main">
          <h3>{phases[phase]}</h3>
          <div className="pw-responsibility"><strong>Responsable: {responsibilities[phase].role}</strong><span>{responsibilities[phase].execution}</span><p>{responsibilities[phase].task}</p></div>
          {(phase === 0 || phase === 2) && (
            <>
              <p>
                {phase === 0
                  ? "Registra de dónde viene el material. Puedes agregar enlaces de redes, web o noticias."
                  : "Agrega referencias y anota qué quieres tomar de ellas: composición, gancho, colores o tono."}
              </p>
              <label>
                Enlace
                <input
                  type="url"
                  value={link}
                  maxLength={2000}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://…"
                />
              </label>
              <label>
                {phase === 0 ? "Nombre de la fuente" : "Qué te gusta de la referencia"}
                <input
                  value={note}
                  maxLength={phase === 0 ? 160 : 500}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <button
                type="button"
                disabled={
                  !link ||
                  !note ||
                  (phase === 0 ? draft.sources.length >= 30 : draft.references.length >= 20)
                }
                onClick={() => addLink(phase === 2)}
              >
                Agregar {phase === 0 ? "fuente" : "referencia"}
              </button>
              <ul className="pw-links">
                {(phase === 0
                  ? draft.sources.map((s) => ({ url: s.url, note: s.title }))
                  : draft.references
                ).map((item, index) => (
                  <li key={`${item.url}-${index}`}>
                    <a href={item.url} target="_blank" rel="noreferrer noopener">
                      {item.note}
                    </a>
                    <button
                      type="button"
                      aria-label={`Quitar ${item.note}`}
                      onClick={() =>
                        edit(
                          phase === 0
                            ? { sources: draft.sources.filter((_, i) => i !== index) }
                            : { references: draft.references.filter((_, i) => i !== index) },
                        )
                      }
                    >
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
              {phase === 0 && (
                <p className="pw-help">
                  Registrar un enlace no descarga sus imágenes. En esta primera versión subes la
                  foto propia o autorizada en la siguiente fase.
                </p>
              )}
              {phase === 2 && (
                <label>
                  Dirección visual
                  <select
                    value={draft.style}
                    onChange={(e) => edit({ style: e.target.value as PostDraft["style"] })}
                  >
                    {postStyles.map((style) => (
                      <option key={style} value={style}>
                        {styleLabels[style]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {(phase === 0 || phase === 1) && (
            <details className="pw-source-import">
              <summary>Recuperar fotos desde un enlace</summary>
              <p>
                Consulta manual de una fuente que puedes usar. Las redes se consultan por sus
                conectores disponibles.
              </p>
              <label>
                Enlace de origen
                <input
                  type="url"
                  maxLength={2000}
                  value={source}
                  onChange={(e) => {
                    setSource(e.target.value);
                    setSearch(null);
                    setAuthorized(false);
                  }}
                  placeholder="https://…"
                />
              </label>
              <label>
                Usuario de Instagram, si es otra cuenta
                <input
                  maxLength={30}
                  value={account}
                  onChange={(e) => {
                    setAccount(e.target.value);
                    setSearch(null);
                  }}
                  placeholder="@usuario"
                />
              </label>
              <label className="pw-check">
                <input
                  type="checkbox"
                  checked={authorized}
                  onChange={(e) => setAuthorized(e.target.checked)}
                />{" "}
                Tengo autorización para consultar esta fuente
              </label>
              <button
                type="button"
                disabled={!authorized || !source}
                onClick={() => void sourceImages()}
              >
                Buscar imágenes
              </button>
              {search && (
                <>
                  <p role="status">{search.message}</p>
                  {search.images.length > 0 && (
                    <>
                      <label>
                        Autor y permiso para reutilizar la foto
                        <input
                          maxLength={500}
                          value={license}
                          onChange={(e) => setLicense(e.target.value)}
                        />
                      </label>
                      <ul className="pw-links">
                        {search.images.map((url, index) => (
                          <li key={url}>
                            <a href={url} target="_blank" rel="noreferrer noopener">
                              Ver imagen {index + 1}
                            </a>
                            <button
                              type="button"
                              disabled={
                                !authorized ||
                                !license.trim() ||
                                draft.candidateMediaIds.length >= 20 ||
                                draft.sources.length >= 30
                              }
                              onClick={() => void sourceImages(url)}
                            >
                              Incorporar candidata {index + 1}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}
            </details>
          )}
          {phase === 1 && (
            <>
              <p>
                Sube una foto y comprueba que puedes usarla. El enlace de origen se registra en
                Fuentes.
              </p>
              <label>
                Fotografía
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <label>
                Autor y permiso de uso
                <input
                  maxLength={500}
                  value={license}
                  onChange={(e) => setLicense(e.target.value)}
                  placeholder="Foto propia, o autor y constancia del permiso"
                />
              </label>
              <button
                type="button"
                disabled={!file || !license.trim() || draft.candidateMediaIds.length >= 20}
                onClick={() => void upload()}
              >
                Subir fotografía
              </button>
              {draft.candidateMediaIds.length > 0 && (
                <div className="pw-candidates" role="group" aria-label="Fotos candidatas">
                  {draft.candidateMediaIds.map((id, i) => (
                    <button
                      type="button"
                      key={id}
                      aria-pressed={draft.mediaId === id}
                      aria-label={`Elegir foto ${i + 1}`}
                      onClick={() => edit({ mediaId: id, photoConfirmed: false })}
                    >
                      <img
                        src={`/api/granjas/medios/${id}?thumbnail=160`}
                        alt={`Foto candidata ${i + 1}`}
                      />
                    </button>
                  ))}
                </div>
              )}
              {draft.mediaId && (
                <>
                  <img
                    className="pw-photo"
                    src={`/api/granjas/medios/${draft.mediaId}?thumbnail=480`}
                    alt="Fotografía seleccionada para el post"
                  />
                  <label className="pw-check">
                    <input
                      type="checkbox"
                      checked={draft.photoConfirmed}
                      onChange={(e) => edit({ photoConfirmed: e.target.checked })}
                    />{" "}
                    Confirmo esta foto y su permiso de uso
                  </label>
                </>
              )}
            </>
          )}
          {phase === 3 && (
            <>
              <h4>1. Recortar la foto</h4>
              {([ ["x", "Encuadre horizontal", 0, 100, 1], ["y", "Encuadre vertical", 0, 100, 1], ["zoom", "Acercamiento", 1, 3, 0.1] ] as const).map(([key, label, min, max, step]) => <label key={key}>{label}: {draft.crop[key]}<input type="range" min={min} max={max} step={step} value={draft.crop[key]} onChange={(e) => edit({ crop: { ...draft.crop, [key]: Number(e.target.value) } })} /></label>)}
              <button type="button" onClick={() => edit({ crop: { x: 50, y: 50, zoom: 1 } })}>Centrar foto</button>
              <h4>2. Título, marca y texto</h4>
              <label>
                Destino
                <select
                  value={draft.channel}
                  onChange={(e) => edit({ channel: e.target.value as PostDraft["channel"] })}
                >
                  {postChannels.map((channel) => (
                    <option value={channel} key={channel}>
                      {channelLabels[channel]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Título de la imagen
                <input
                  value={draft.title}
                  maxLength={90}
                  onChange={(e) => edit({ title: e.target.value })}
                />
              </label>
              <label>
                Marca o usuario
                <input
                  value={draft.brand}
                  maxLength={60}
                  onChange={(e) => edit({ brand: e.target.value })}
                />
              </label>
              <label>
                Texto para acompañar la imagen
                <textarea
                  rows={6}
                  maxLength={2200}
                  value={draft.caption}
                  onChange={(e) => edit({ caption: e.target.value })}
                />
              </label>
              <p className="pw-help">
                Composición local con tu encuadre: revisa que no corte personas ni texto
                importante. Esta versión prepara un post por destino; puedes cambiar el canal y
                volver a aprobar.
              </p>
            </>
          )}
          {(phase === 4 || phase === 5) && (
            <>
              <p>
                <strong>{channelLabels[draft.channel]}</strong> · {styleLabels[draft.style]}
              </p>
              <p className="pw-caption">{draft.caption}</p>
              {phase === 4 ? (
                <>
                  <p>
                    Comprueba foto, recorte, título, marca y texto. Aprobar guarda una preferencia;
                    no publica.
                  </p>
                  <label>
                    ¿Qué te gustó o qué quieres mejorar?
                    <textarea
                      rows={3}
                      value={reason}
                      maxLength={500}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!reason.trim()}
                    onClick={() => void save(draft, "approve")}
                  >
                    Aprobar esta versión
                  </button>
                  <button type="button" disabled={!reason.trim() || dirty} onClick={() => void save(draft, "request_changes")}>Pedir cambios y volver a editar</button>
                </>
              ) : (
                <>
                  <p>Descarga imagen PNG, texto y registro de fuentes para subirlos manualmente.</p>
                  {approved && (
                    <a
                      className="pw-button"
                      href={`/api/granjas/post-workflow?room=${encodeURIComponent(room)}&mode=export&revision=${state.revision}`}
                    >
                      Descargar post aprobado · ZIP
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          "¿Preparar otro post? La entrega aprobada queda en el historial y tus preferencias se mantienen.",
                        )
                      )
                        void save(draft, "new");
                    }}
                  >
                    Preparar otro post
                  </button>
                </>
              )}
            </>
          )}
          <div className="pw-actions">
            <button
              type="button"
              disabled={phase === 0}
              onClick={() => void save({ ...draft, phase: phase === 5 ? 3 : phase - 1 })}
            >
              Anterior
            </button>
            <button type="button" onClick={() => void save(draft)}>
              Guardar cambios
            </button>
            {phase < 4 && (
              <button
                type="button"
                disabled={phase === 1 && !draft.photoConfirmed}
                onClick={() => void save({ ...draft, phase: phase + 1 })}
              >
                Guardar y continuar
              </button>
            )}
          </div>
        </div>
        <aside className="pw-aside">
          {draft.mediaId && state.draft.photoConfirmed && (
            <>
              <h3>Vista del diseño guardado</h3>
              <img
                key={preview}
                className="pw-preview"
                src={preview}
                alt="Diseño del post guardado con título y marca"
              />
              {dirty && <p>Guarda los cambios para actualizar la vista.</p>}
            </>
          )}
          <h3>Entregas aprobadas</h3>
          {history.length ? (
            <ul className="pw-history">
              {history.map((delivery) => (
                <li key={delivery.id}>
                  <strong>{delivery.draft.title}</strong>
                  <span>
                    {channelLabels[delivery.draft.channel]} ·{" "}
                    {new Date(delivery.date).toLocaleDateString("es-SV")}
                  </span>
                  <a
                    href={`/api/granjas/post-workflow?room=${encodeURIComponent(room)}&mode=export&delivery=${delivery.id}`}
                  >
                    Descargar esta entrega
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p>Tus posts aprobados aparecerán aquí y se conservarán al preparar otro.</p>
          )}
          {state.changeRequests.length > 0 && <><h3>Mejoras solicitadas</h3><ul>{state.changeRequests.slice(-5).reverse().map((request, index) => <li key={`${request.date}:${index}`}>{request.reason}</li>)}</ul></>}
          <h3>Tu criterio, con memoria</h3>
          <p>
            {state.decisions.length
              ? `${state.decisions.length} versiones elegidas en esta sala.`
              : "Todavía no has aprobado un diseño en esta sala."}
          </p>
          {state.decisions
            .slice(-3)
            .reverse()
            .map((decision) => (
              <blockquote key={decision.hash}>
                <strong>{styleLabels[decision.style]}</strong>
                <p>{decision.reason}</p>
              </blockquote>
            ))}
          <p className="pw-help">
            El siguiente borrador parte del último estilo que aprobaste. Esto registra tus gustos;
            no entrena un modelo.
          </p>
          <h3>¿Qué funciona mejor?</h3>
          <p>
            Sin resultados registrados todavía. Elegir una referencia no demuestra que consiga más
            alcance, guardados o consultas.
          </p>
        </aside>
      </fieldset>
    </div>
  );
}
