import type { Encargo } from "../produccion/modelo";
import { leerProduccion } from "../produccion/almacen";
import { WorkflowError } from "../workflow";
import { base } from "./db";
import { sha256 } from "./huella";
import { canonico } from "./modelo";
import { aprobacionPieza, leerPieza } from "./publicacion";

export type ExportSource = "piece" | "assignment";
export type ApprovedVersion = {
  source: ExportSource;
  itemId: string;
  version: number;
  digest: string;
  title: string;
  exportedAt: string | null;
};

export function exportKey(v: Pick<ApprovedVersion, "source" | "itemId" | "version" | "digest">) {
  return [v.source, v.itemId, v.version, v.digest].join("/");
}

function approvedAssignment(e: Encargo): ApprovedVersion | null {
  if (e.estado !== "aprobado" || !e.canales.includes("youtube")) return null;
  const { titulo, canales, agente, proveedor, encargo, resultado, fuentes, dependencia } = e;
  return {
    source: "assignment",
    itemId: e.id,
    version: e.version,
    title: titulo,
    exportedAt: null,
    digest: sha256(
      canonico({ titulo, canales, agente, proveedor, encargo, resultado, fuentes, dependencia }),
    ),
  };
}

function recordExport(v: ApprovedVersion) {
  base()
    .prepare(
      `insert into approved_exports (source, item_id, version, digest, title, exported_at)
    values (?, ?, ?, ?, ?, ?) on conflict do nothing`,
    )
    .run(v.source, v.itemId, v.version, v.digest, v.title, new Date().toISOString());
}

export function recordAssignmentExport(e: Encargo) {
  const v = approvedAssignment(e);
  if (v) recordExport(v);
}

export function recordVideoExport(
  pieceId: string,
  version: number,
  mediaId: string,
  mediaDigest: string,
) {
  const p = leerPieza(pieceId);
  const [media] = p.contenido.medios;
  if (
    p.version !== version ||
    !aprobacionPieza(p.id, p.hash) ||
    p.contenido.medios.length !== 1 ||
    media?.mime !== "video/mp4" ||
    media.id !== mediaId ||
    media.sha256 !== mediaDigest
  )
    throw new WorkflowError("La versión o el MP4 cambió. Volvé a abrir la pieza aprobada.", 409);
  recordExport({
    source: "piece",
    itemId: p.id,
    version,
    digest: p.hash,
    title: p.contenido.titulo,
    exportedAt: null,
  });
}

export async function approvedVersions(sources: ExportSource[]) {
  const allowed = JSON.stringify(sources);
  const saved = base()
    .prepare(
      `select source, item_id as itemId, version, digest, title, exported_at as exportedAt
    from approved_exports where source in (select value from json_each(?)) order by exported_at desc`,
    )
    .all(allowed) as ApprovedVersion[];
  const options = new Map(saved.map((v) => [exportKey(v), v]));
  function add(v: ApprovedVersion | null) {
    if (v && !options.has(exportKey(v))) options.set(exportKey(v), v);
  }
  // Las descargas antiguas no tenían recibo. Se admite la declaración del propietario solo
  // si podemos identificar la aprobación en el historial local de esa revisión.
  if (sources.includes("piece")) {
    const rows = base()
      .prepare(
        `select 'piece' as source, v.pieza_id as itemId, v.version, v.hash as digest,
      json_extract(v.contenido, '$.titulo') as title, null as exportedAt
      from pieza_versiones v where json_array_length(v.contenido, '$.medios') = 1
      and json_extract(v.contenido, '$.medios[0].mime') = 'video/mp4'
      and exists (select 1 from aprobaciones a where a.objeto = 'pieza' and a.objeto_id = v.pieza_id
        and a.hash = v.hash and a.creado >= v.creado and not exists (
          select 1 from pieza_versiones later where later.pieza_id = v.pieza_id
          and later.version > v.version and later.creado <= a.creado))
      order by v.creado desc`,
      )
      .all() as ApprovedVersion[];
    rows.forEach(add);
  }
  if (sources.includes("assignment"))
    (await leerProduccion()).encargos.forEach((e) => add(approvedAssignment(e)));
  return [...options.values()];
}
