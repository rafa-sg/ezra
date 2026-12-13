import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { listarMedios } from "@/lib/granjas/medios";
import { storyClips, storySchema } from "@/lib/radar/story-model";
import { renderStory } from "@/lib/radar/story-render";

import { readStoryDraft, saveStoryDraft, saveStorySchema } from "@/lib/radar/story-draft";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { usuario } = await administrador("laboratorio");
    return Response.json(
      { clips: storyClips(listarMedios()), ...readStoryDraft(usuario) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return errorApi(error);
  }
}

export async function POST(request: Request) {
  try {
    await administrador("laboratorio", "escribir");
    const story = await cuerpo(request, storySchema);
    const media = await renderStory(story);
    return Response.json({ id: media.id, name: media.nombre }, { status: 201 });
  } catch (error) {
    return errorApi(error);
  }
}

export async function PUT(request: Request) {
  try {
    const { usuario } = await administrador("laboratorio", "escribir");
    const { revision, story } = await cuerpo(request, saveStorySchema);
    return Response.json(saveStoryDraft(usuario, revision, story));
  } catch (error) {
    return errorApi(error);
  }
}
