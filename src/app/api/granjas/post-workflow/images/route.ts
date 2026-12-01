import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import {
  importPostImage,
  searchPostImages,
  sourceImageRequestSchema,
} from "@/lib/granjas/post-source-images";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    await administrador("granjas", "escribir");
    const input = await cuerpo(request, sourceImageRequestSchema, 10000);
    return Response.json(
      input.action === "search"
        ? { search: await searchPostImages(input.source, input.account) }
        : { media: await importPostImage(input) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return errorApi(error);
  }
}
