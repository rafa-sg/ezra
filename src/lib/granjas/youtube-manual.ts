import { WorkflowError } from "../workflow";
import { base, transaccion } from "./db";
import {
  approvedVersions,
  exportKey,
  type ApprovedVersion,
  type ExportSource,
} from "./approved-exports";
import { conexionDe } from "./conexiones";
import { readOwnedVideo } from "./youtube-metricas";
import { permite, type Equipo } from "../equipo/modelo";

export function youtubeVideoId(link: string) {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    throw new WorkflowError("Pegá un enlace válido de YouTube.", 422);
  }
  let id: string | null | undefined;
  if (url.protocol === "https:" && !url.username && !url.password && !url.port) {
    if (url.hostname === "youtu.be") id = url.pathname.match(/^\/([\w-]{11})\/?$/)?.[1];
    if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
      id =
        url.pathname === "/watch" && url.searchParams.getAll("v").length === 1
          ? url.searchParams.get("v")
          : url.pathname.match(/^\/(?:shorts|live)\/([\w-]{11})\/?$/)?.[1];
    }
    if (url.hostname === "studio.youtube.com")
      id = url.pathname.match(/^\/video\/([\w-]{11})\/edit\/?$/)?.[1];
  }
  if (!id || !/^[\w-]{11}$/.test(id))
    throw new WorkflowError("Usá el enlace de un video de YouTube, Shorts o YouTube Studio.", 422);
  return id;
}

function sourcesFor(team: Equipo): ExportSource[] {
  const sources: ExportSource[] = [];
  if (permite(team, "granjas")) sources.push("piece");
  if (permite(team, "encargos")) sources.push("assignment");
  return sources;
}
function identity(connection: string, team: Equipo) {
  const c = conexionDe(connection, team);
  if (c.canal !== "youtube" || !c.identidad?.id)
    throw new WorkflowError("Seleccioná tu canal de YouTube.", 422);
  return c.identidad.id;
}
export async function manualLibrary(connection: string, team: Equipo) {
  const channel = identity(connection, team);
  const sources = sourcesFor(team);
  const options = await approvedVersions(sources);
  const links = base()
    .prepare(
      `select l.video_id as videoId, l.source, l.item_id as itemId, l.version, l.title, l.linked_at as linkedAt,
      e.exported_at as exportedAt
    from youtube_manual_links l left join approved_exports e
      on e.source=l.source and e.item_id=l.item_id and e.version=l.version and e.digest=l.digest and e.exported_at <= l.linked_at
    where l.connection_id = ? and l.channel_id = ? and l.source in (select value from json_each(?))
    order by l.linked_at desc`,
    )
    .all(connection, channel, JSON.stringify(sources)) as {
    videoId: string;
    source: ExportSource;
    itemId: string;
    version: number;
    title: string;
    linkedAt: string;
    exportedAt: string | null;
  }[];
  return {
    options: options.map((v) => ({
      key: exportKey(v),
      title: v.title,
      source: v.source,
      version: v.version,
      exportedAt: v.exportedAt,
    })),
    links,
    canWrite: permite(team, "apps", true),
  };
}
export async function measureManualLink(connection: string, team: Equipo, videoId: string) {
  const channel = identity(connection, team);
  const row = base()
    .prepare(
      "select source from youtube_manual_links where connection_id=? and channel_id=? and video_id=?",
    )
    .get(connection, channel, videoId);
  if (!row || !sourcesFor(team).includes(row.source as ExportSource))
    throw new WorkflowError("Vínculo no disponible.", 404);
  return readOwnedVideo(connection, videoId);
}
export async function linkManualVideo(connection: string, team: Equipo, link: string, key: string) {
  if (!permite(team, "apps", true)) throw new WorkflowError("Tu acceso es de solo lectura.", 403);
  const channel = identity(connection, team);
  const videoId = youtubeVideoId(link);
  const version = (await approvedVersions(sourcesFor(team))).find((v) => exportKey(v) === key);
  if (!version) throw new WorkflowError("Seleccioná una versión aprobada disponible.", 409);
  const measurement = await readOwnedVideo(connection, videoId);
  transaccion((db) => {
    if (identity(connection, team) !== channel || measurement.channelId !== channel)
      throw new WorkflowError("La conexión cambió durante la verificación.", 409);
    const prior = db
      .prepare(
        `select source, item_id as itemId, version, digest from youtube_manual_links
      where connection_id=? and channel_id=? and video_id=?`,
      )
      .get(connection, channel, videoId) as ApprovedVersion | undefined;
    if (prior && exportKey(prior) !== key)
      throw new WorkflowError("Este video ya está vinculado a otra versión.", 409);
    const receipt = db
      .prepare(
        `select pieza_id, hash from recibos where canal='youtube' and cuenta_id=? and remoto_id=?
      and estado in ('publicado','borrador_subido')`,
      )
      .all(channel, videoId);
    if (
      receipt.some(
        (r) =>
          version.source !== "piece" || r.pieza_id !== version.itemId || r.hash !== version.digest,
      )
    )
      throw new WorkflowError(
        "Ya existe un recibo de Ezra para otra pieza o versión de este video.",
        409,
      );
    if (!prior)
      db.prepare(
        `insert into youtube_manual_links
      (connection_id,channel_id,video_id,source,item_id,version,digest,title,linked_at) values (?,?,?,?,?,?,?,?,?)`,
      ).run(
        connection,
        channel,
        videoId,
        version.source,
        version.itemId,
        version.version,
        version.digest,
        version.title,
        measurement.measuredAt,
      );
  });
  return measurement;
}

export function unlinkManualVideo(connection: string, team: Equipo, videoId: string) {
  if (!permite(team, "apps", true)) throw new WorkflowError("Tu acceso es de solo lectura.", 403);
  const channel = identity(connection, team);
  base()
    .prepare(
      `delete from youtube_manual_links where connection_id=? and channel_id=? and video_id=?
    and source in (select value from json_each(?))`,
    )
    .run(connection, channel, videoId, JSON.stringify(sourcesFor(team)));
}
