"use client";
import { useEffect, useState } from "react";
import { pedir } from "../granjas/cliente";
import { characterReferenceSchema, type CharacterReference } from "@/lib/radar/personaje-modelo";
import "./character-references.css";
export function CharacterReferences({
  scope,
  initialReference,
  onChange,
  onReady,
  disabled,
}: {
  scope: string;
  initialReference?: CharacterReference;
  onChange: (reference: CharacterReference) => void;
  onReady: (ready: boolean) => void;
  disabled: boolean;
}) {
  const [reference, setReference] = useState<CharacterReference>(() =>
    characterReferenceSchema.parse({}),
  );
  const [revision, setRevision] = useState(0);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [permission, setPermission] = useState(false);
  const [license, setLicense] = useState("");
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    onReady(false);
    pedir<{ revision: number; reference: CharacterReference }>(
      `/api/radar/personaje?scope=${encodeURIComponent(scope)}`,
      undefined,
      { signal: controller.signal },
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setRevision(result.revision);
        const next = initialReference ?? result.reference;
        setReference(next);
        setSaved(JSON.stringify(result.reference));
        setLoaded(true);
        onChange(next);
        onReady(true);
        setMessage("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) setMessage((e as Error).message);
      });
    return () => controller.abort();
  }, [scope, onChange, onReady, retry, initialReference]);
  function edit(next: CharacterReference) {
    setReference(next);
    onChange(next);
    setMessage("");
  }
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const result = await pedir<{ revision: number; reference: CharacterReference }>(
        "/api/radar/personaje",
        { scope, revision, reference },
      );
      setRevision(result.revision);
      setSaved(JSON.stringify(result.reference));
      setMessage("Referencias guardadas para esta familia de prompts.");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    if (
      file.size > 8 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    ) {
      setMessage("Usa una foto JPEG, PNG o WebP de hasta 8 MB.");
      return;
    }
    setBusy(true);
    onReady(false);
    setMessage("");
    try {
      const form = new FormData();
      form.set("archivo", file);
      form.set("licencia", license.trim());
      const response = await fetch("/api/granjas/medios", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudo subir la referencia.");
      edit({ ...reference, mediaIds: [...new Set([...reference.mediaIds, result.medio.id])] });
      setMessage("Referencia añadida. Guarda para conservarla al volver al Laboratorio.");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
      onReady(true);
    }
  }
  return (
    <section className="ez-character" aria-label="Referencias visuales del personaje">
      <h5>Personaje y cara de referencia</h5>
      <p>Sube hasta 3 fotos de la misma persona para orientar la cara de Rodrigo en las escenas.</p>
      {!loaded ? (
        <>
          <p role="status">{message || "Cargando referencias…"}</p>
          {message && (
            <button type="button" className="ep-boton" onClick={() => setRetry((n) => n + 1)}>
              Reintentar
            </button>
          )}
        </>
      ) : (
        <fieldset disabled={disabled || busy}>
          <label>
            Nombre del personaje
            <input
              maxLength={80}
              placeholder="Rodrigo"
              value={reference.name}
              onChange={(e) => edit({ ...reference, name: e.target.value })}
            />
          </label>
          <label>
            Qué conservar de su apariencia
            <textarea
              rows={2}
              maxLength={600}
              placeholder="Conservar su rostro, cabello y lentes; adaptarlo a la animación del guion."
              value={reference.instructions}
              onChange={(e) => edit({ ...reference, instructions: e.target.value })}
            />
          </label>
          <div className="ez-character-photos">
            {reference.mediaIds.map((id, index) => (
              <figure key={id}>
                <img
                  src={`/api/granjas/medios/${id}?thumbnail=160`}
                  alt={`Cara de referencia de ${reference.name || "tu personaje"}, foto ${index + 1}`}
                />
                <button
                  type="button"
                  className="ep-boton"
                  onClick={() =>
                    edit({
                      ...reference,
                      mediaIds: reference.mediaIds.filter((item) => item !== id),
                    })
                  }
                >
                  Quitar foto {index + 1}
                </button>
              </figure>
            ))}
          </div>
          <label>
            Autor y permiso de uso
            <input
              maxLength={500}
              value={license}
              placeholder="Foto propia o permiso de Rodrigo para usar su imagen"
              onChange={(e) => setLicense(e.target.value)}
            />
          </label>
          <label className="ez-character-check">
            <input
              type="checkbox"
              checked={permission}
              onChange={(e) => setPermission(e.target.checked)}
            />{" "}
            Tengo permiso para usar estas fotos como referencia del personaje.
          </label>
          <label>
            Agregar foto de referencia
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={
                !permission ||
                !license.trim() ||
                !reference.name.trim() ||
                reference.mediaIds.length >= 3
              }
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            className="ep-boton"
            disabled={
              saved === JSON.stringify(reference) ||
              (reference.mediaIds.length > 0 && !reference.name.trim())
            }
            onClick={() => void save()}
          >
            Guardar referencias
          </button>
          {message && <p role="status">{message}</p>}
          <small>
            Al generar una imagen, las fotos seleccionadas se envían al proveedor de imágenes
            configurado. Se usan como referencia de identidad; el parecido puede variar. Las escenas
            ya creadas conservan su imagen: usa «Otra imagen» para rehacerlas con esta cara.
          </small>
        </fieldset>
      )}
    </section>
  );
}
