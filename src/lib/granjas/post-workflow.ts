import { createHash } from "node:crypto";
import sharp from "sharp";
import JSZip from "jszip";
import { leerAjuste, guardarAjuste } from "./ajustes";
import { base, transaccion } from "./db";
import { leerMedio, leerBytesMedio } from "./medios";
import { WorkflowError } from "../workflow";
import {
  postDeliverySchema,
  postDraftSchema,
  postStateSchema,
  postRequestSchema,
  type PostDraft,
  type PostDelivery,
} from "./post-workflow-model";
const key = (user: string, room: string) => `post-workflow:${JSON.stringify([user, room])}`;
export const readPostState = (user: string, room: string) =>
  leerAjuste(key(user, room), postStateSchema, postStateSchema.parse({}));
const deliveryPrefix = (user: string, room: string) => `${key(user, room)}:delivery:`;
export function postHistory(user: string, room: string): PostDelivery[] {
  const prefix = deliveryPrefix(user, room);
  const rows = base()
    .prepare(
      "select valor from ajustes_estudio where instr(clave, ?) = 1 order by actualizado desc",
    )
    .all(prefix) as { valor: string }[];
  return rows.map((row) => postDeliverySchema.parse(JSON.parse(row.valor)));
}
export function readPostDelivery(user: string, room: string, id: string): PostDelivery {
  const found = postHistory(user, room).find((delivery) => delivery.id === id);
  if (!found) throw new WorkflowError("Entrega no encontrada en esta sala.", 404);
  return found;
}
export function postHash(draft: PostDraft) {
  const { phase: _phase, crop, ...content } = draft;
  void _phase;
  const meaningful = crop.x === 50 && crop.y === 50 && crop.zoom === 1 ? content : { ...content, crop };
  return createHash("sha256").update(JSON.stringify(meaningful)).digest("hex");
}
function validatePhoto(draft: PostDraft) {
  if (!draft.mediaId || !draft.photoConfirmed)
    throw new WorkflowError("Selecciona y confirma la foto antes de continuar.", 422);
  const media = leerMedio(draft.mediaId);
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(media.mime) ||
    !media.licencia ||
    media.generado
  )
    throw new WorkflowError("Elige una fotografía JPEG, PNG o WebP propia o con permiso.", 422);
  return media;
}
export function savePostState(user: string, input: unknown) {
  const request = postRequestSchema.parse(input);
  return transaccion(() => {
    const current = readPostState(user, request.room);
    if (request.action === "migrate") {
      if (
        !/^farm:[0-9a-f-]{36}$/i.test(request.room) ||
        !request.legacyRoom ||
        request.legacyRoom === request.room
      )
        throw new WorkflowError("La sala no admite esta migración.", 422);
      if (current.revision > 0) return current;
      const legacy = readPostState(user, request.legacyRoom);
      if (legacy.revision === 0) return current;
      for (const entry of postHistory(user, request.legacyRoom))
        guardarAjuste(
          `${deliveryPrefix(user, request.room)}${entry.id}`,
          postDeliverySchema,
          entry,
        );
      return guardarAjuste(key(user, request.room), postStateSchema, legacy);
    }
    if (current.revision !== request.revision)
      throw new WorkflowError("Este post cambió en otra ventana. Recarga antes de guardar.", 409);
    let draft = request.draft;
    if (draft.phase >= 2) validatePhoto(draft);
    if (draft.phase >= 4 && (!draft.title || !draft.brand || !draft.caption))
      throw new WorkflowError("Completa título, marca y texto antes de revisar.", 422);
    let approvedHash = current.approvedHash === postHash(draft) ? current.approvedHash : null;
    const decisions = [...current.decisions];
    const changeRequests = [...current.changeRequests];
    if (request.action === "request_changes") {
      if (current.draft.phase !== 4 || draft.phase !== 4 || postHash(current.draft) !== postHash(draft)) throw new WorkflowError("Guarda el post en revisión antes de pedir cambios.", 409);
      if (!request.reason) throw new WorkflowError("Describe qué quieres mejorar.", 422);
      changeRequests.push({ reason: request.reason, hash: postHash(draft), date: new Date().toISOString() });
      draft = { ...draft, phase: 3 }; approvedHash = null;
    }
    if (request.action === "approve") {
      if (current.draft.phase !== 4 || postHash(current.draft) !== postHash(draft))
        throw new WorkflowError("Guarda el diseño y revisa su vista previa antes de aprobar.", 409);
      validatePhoto(draft);
      if (draft.phase !== 4 || !draft.title || !draft.brand || !draft.caption || !request.reason)
        throw new WorkflowError("Revisa el diseño y escribe qué te gustó antes de aprobar.", 422);
      approvedHash = postHash(draft);
      if (!decisions.some((d) => d.hash === approvedHash))
        decisions.push({
          hash: approvedHash,
          style: draft.style,
          channel: draft.channel,
          reason: request.reason,
          date: new Date().toISOString(),
        });
      if (!postHistory(user, request.room).some((entry) => entry.hash === approvedHash)) {
        const delivery = {
          id: crypto.randomUUID(),
          draft: { ...draft, phase: 5 },
          hash: approvedHash,
          date: new Date().toISOString(),
          reason: request.reason,
        };
        guardarAjuste(
          `${deliveryPrefix(user, request.room)}${delivery.id}`,
          postDeliverySchema,
          delivery,
        );
      }
      draft = { ...draft, phase: 5 };
    } else if (draft.phase === 5 && !approvedHash)
      throw new WorkflowError("Esta versión todavía no está aprobada.", 422);
    if (request.action === "new") {
      if (
        current.approvedHash === postHash(current.draft) &&
        !postHistory(user, request.room).some((entry) => entry.hash === current.approvedHash)
      ) {
        const lastDecision = current.decisions.find(
          (decision) => decision.hash === current.approvedHash,
        );
        const delivery = {
          id: crypto.randomUUID(),
          draft: current.draft,
          hash: current.approvedHash,
          date: lastDecision?.date ?? new Date().toISOString(),
          reason: lastDecision?.reason ?? "Aprobación previa al historial de entregas.",
        };
        guardarAjuste(
          `${deliveryPrefix(user, request.room)}${delivery.id}`,
          postDeliverySchema,
          delivery,
        );
      }

      const last = decisions.at(-1);
      draft = postDraftSchema.parse({
        style: last?.style,
        channel: last?.channel,
        brand: current.draft.brand,
      });
      approvedHash = null;
    }
    return guardarAjuste(key(user, request.room), postStateSchema, {
      revision: current.revision + 1,
      draft,
      approvedHash,
      decisions: decisions.slice(-200),
      changeRequests: changeRequests.slice(-200),
    });
  });
}
const escapeXml = (value: string) =>
  value.replace(
    /[<>&"']/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!,
  );
export function postCropRegion(width: number, height: number, ratio: number, crop: PostDraft["crop"]) {
  const cropWidth = Math.max(1, Math.min(width, Math.round(Math.min(width, height * ratio) / crop.zoom)));
  const cropHeight = Math.max(1, Math.min(height, Math.round(cropWidth / ratio)));
  return { left: Math.round((width - cropWidth) * crop.x / 100), top: Math.round((height - cropHeight) * crop.y / 100), width: cropWidth, height: cropHeight };
}
export async function renderPost(draft: PostDraft) {
  const media = validatePhoto(draft);
  const height = draft.channel === "whatsapp" ? 1920 : 1350;
  const lines = draft.title.match(/.{1,22}(?:\s|$)|.{1,22}/g) ?? [draft.title];
  const textY = draft.style === "announcement" ? height - 490 : 180;
  const overlay = Buffer.from(
    `<svg width="1080" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="1080" height="${height}" fill="black" opacity="0.4"/>${draft.style === "guide" ? `<rect x="40" y="60" width="1000" height="520" rx="24" fill="#002f4b" opacity="0.88"/>` : ""}<g fill="white" font-family="sans-serif" font-weight="bold" font-size="72">${lines.map((line, i) => `<text x="76" y="${textY + i * 88}">${escapeXml(line.trim())}</text>`).join("")}</g><text x="76" y="${height - 100}" fill="white" font-family="sans-serif" font-size="38">${escapeXml(draft.brand)}</text></svg>`,
  );
  const normalized = await sharp(await leerBytesMedio(media)).rotate().toBuffer({ resolveWithObject: true });
  const region = postCropRegion(normalized.info.width, normalized.info.height, 1080 / height, draft.crop);
  return sharp(normalized.data)
    .extract(region)
    .resize(1080, height, { fit: "fill" })
    .composite([{ input: overlay }])
    .png()
    .toBuffer();
}
export async function exportPost(user: string, room: string, revision: number) {
  const state = readPostState(user, room);
  if (state.revision !== revision || state.approvedHash !== postHash(state.draft))
    throw new WorkflowError("Guarda y aprueba la versión actual antes de descargar.", 409);
  return packagePost(
    state.draft,
    state.approvedHash,
    state.decisions.filter((d) => d.hash === state.approvedHash),
  );
}
export async function exportPostDelivery(user: string, room: string, id: string) {
  const delivery = readPostDelivery(user, room, id);
  if (postHash(delivery.draft) !== delivery.hash)
    throw new WorkflowError("La entrega no coincide con su revisión.", 409);
  return packagePost(delivery.draft, delivery.hash, [
    { reason: delivery.reason, date: delivery.date },
  ]);
}
async function packagePost(draft: PostDraft, hash: string, decisions: object[]) {
  const media = validatePhoto(draft);
  const zip = new JSZip();
  zip.file(`${draft.channel}.png`, await renderPost(draft));
  zip.file("texto.txt", draft.caption);
  zip.file(
    "fuentes-y-revision.json",
    JSON.stringify(
      {
        ...draft,
        hash,
        decisions,
        photo: {
          id: media.id,
          sha256: media.sha256,
          license: media.licencia,
          provenance: media.procedencia,
        },
      },
      null,
      2,
    ),
  );
  return zip.generateAsync({ type: "uint8array" });
}
