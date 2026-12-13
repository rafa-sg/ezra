"use client";
import { useEffect, useState } from "react";
import type { manualLibrary } from "@/lib/granjas/youtube-manual";
import type { readOwnedVideo } from "@/lib/granjas/youtube-metricas";
import { pedir } from "./cliente";

type Library = Awaited<ReturnType<typeof manualLibrary>>;
type Reading = Awaited<ReturnType<typeof readOwnedVideo>>;
const endpoint = "/api/granjas/youtube/vinculos";

export function ManualYoutube({ connection, locale }: { connection: string; locale: string }) {
  const t = (es: string, en: string) => (locale === "es" ? es : en);
  const [library, setLibrary] = useState<Library | null>(null);
  const [key, setKey] = useState("");
  const [link, setLink] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [readings, setReadings] = useState<Record<string, Reading>>({});
  const resource = endpoint + "?conexion=" + encodeURIComponent(connection);
  useEffect(() => {
    const controller = new AbortController();
    pedir<Library>(resource, undefined, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setLibrary(data);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [resource, retry]);
  async function request(videoId?: string) {
    setBusy(true);
    setError("");
    try {
      const reading = await pedir<Reading>(
        endpoint,
        videoId
          ? { action: "measure", connection, videoId }
          : { action: "link", connection, link, key, confirmed },
      );
      setReadings((previous) => ({ ...previous, [reading.videoId]: reading }));
      if (!videoId) {
        setLibrary(await pedir<Library>(resource));
        setConfirmed(false);
        setLink("");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function unlink(videoId: string) {
    if (
      !window.confirm(
        t(
          "¿Quitar este vínculo local? El video seguirá en YouTube.",
          "Remove this local link? The video will stay on YouTube.",
        ),
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await pedir(endpoint, { action: "unlink", connection, videoId });
      setLibrary(await pedir<Library>(resource));
      setReadings((previous) => {
        const next = { ...previous };
        delete next[videoId];
        return next;
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const format = (n: number | null) =>
    n == null ? "—" : n.toLocaleString(locale === "es" ? "es-SV" : "en-US");
  return (
    <section className="ez-yt-manual ez-tarjeta" aria-labelledby="yt-manual-title">
      <h3 id="yt-manual-title">
        {t("Videos que subiste por tu cuenta", "Videos you uploaded yourself")}
      </h3>
      {error && <p role="alert">{error}</p>}
      {!library && error && (
        <button type="button" onClick={() => setRetry((i) => i + 1)}>
          {t("Reintentar", "Retry")}
        </button>
      )}
      {library?.canWrite &&
        (library.options.length ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void request();
            }}
          >
            <label>
              {t("Versión aprobada de Ezra", "Approved Ezra version")}
              <select
                required
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  setConfirmed(false);
                }}
              >
                <option value="">
                  {t("Elegí la versión que exportaste", "Choose the version you exported")}
                </option>
                {library.options.map((v) => (
                  <option key={v.key} value={v.key}>
                    {v.title} · v{v.version} ·{" "}
                    {v.source === "piece" ? "MP4" : t("encargo ZIP", "brief ZIP")} ·{" "}
                    {v.exportedAt
                      ? t("exportación registrada", "recorded export")
                      : t("sin recibo de descarga", "no download receipt")}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Enlace del video de YouTube", "YouTube video link")}
              <input
                type="url"
                required
                maxLength={2048}
                placeholder="https://youtu.be/…"
                value={link}
                onChange={(e) => {
                  setLink(e.target.value);
                  setConfirmed(false);
                }}
              />
            </label>
            <label className="ep-checkbox">
              <input
                type="checkbox"
                required
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {t(
                "Confirmo que usé esta exportación para el video del enlace.",
                "I used this export for the video at this link.",
              )}
            </label>
            <button className="ep-boton" disabled={busy || !confirmed || !key || !link}>
              {t("Verificar canal y vincular", "Verify channel and link")}
            </button>
          </form>
        ) : (
          <p>
            {t(
              "Las versiones aprobadas de tus piezas MP4 y de tus encargos para YouTube aparecen aquí.",
              "Approved MP4 pieces and approved YouTube brief versions appear here.",
            )}
          </p>
        ))}
      {library?.links.map((v) => {
        const data = readings[v.videoId];
        return (
          <article key={v.videoId}>
            <h4>
              {v.title} · v{v.version} · {v.source === "piece" ? "MP4" : "ZIP"}
            </h4>
            <small>
              {v.exportedAt
                ? t("Exportación registrada por Ezra", "Export recorded by Ezra")
                : t("Exportación confirmada por vos", "Export confirmed by you")}
            </small>
            {" · "}
            <a
              href={`https://www.youtube.com/watch?v=${v.videoId}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              {data?.title || v.videoId}
            </a>
            {data && (
              <p role="status">
                {t("Vistas", "Views")} {format(data.views)} · {t("Me gusta", "Likes")}{" "}
                {format(data.likes)} · {t("Comentarios", "Comments")} {format(data.comments)}
                <br />
                <small>
                  {t("Lectura de YouTube", "YouTube reading")} ·{" "}
                  {new Date(data.measuredAt).toLocaleString(locale)} ·{" "}
                  {{
                    public: t("Público", "Public"),
                    private: t("Privado", "Private"),
                    unlisted: t("No listado", "Unlisted"),
                  }[data.visibility] ?? data.visibility}
                </small>
              </p>
            )}
            <button
              type="button"
              className="ez-boton-blanco"
              disabled={busy}
              onClick={() => void request(v.videoId)}
            >
              {t("Consultar métricas", "Read metrics")}
            </button>
            {library.canWrite && (
              <button
                type="button"
                className="ez-boton-blanco"
                disabled={busy}
                onClick={() => void unlink(v.videoId)}
              >
                {t("Quitar vínculo", "Remove link")}
              </button>
            )}
          </article>
        );
      })}
    </section>
  );
}
