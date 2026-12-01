import { z } from "zod";
import { administrador, cuerpo, errorApi } from "@/lib/granjas/api";
import { leerAjuste, guardarAjuste } from "@/lib/granjas/ajustes";
import { transaccion } from "@/lib/granjas/db";
import { characterReferenceSchema } from "@/lib/radar/personaje-modelo";
import { prepareCharacterImages } from "@/lib/radar/personaje";
import { WorkflowError } from "@/lib/workflow";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const scopeSchema = z.union([z.literal("general"), z.string().uuid()]);
const stateSchema = z.object({
  revision: z.number().int().min(0).default(0),
  reference: characterReferenceSchema.default(() => characterReferenceSchema.parse({})),
});
const key = (user: string, scope: string) =>
  `laboratorio:personaje:${JSON.stringify([user, scope])}`;
const read = (user: string, scope: string) =>
  leerAjuste(key(user, scope), stateSchema, stateSchema.parse({}));
export async function GET(request: Request) {
  try {
    const { usuario } = await administrador("laboratorio");
    const scope = scopeSchema.parse(new URL(request.url).searchParams.get("scope") ?? "general");
    return Response.json(read(usuario, scope), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return errorApi(error);
  }
}
export async function POST(request: Request) {
  try {
    const { usuario } = await administrador("laboratorio", "escribir");
    const input = await cuerpo(
      request,
      z.object({
        scope: scopeSchema,
        revision: z.number().int().min(0),
        reference: characterReferenceSchema,
      }),
      10000,
    );
    await prepareCharacterImages(input.reference);
    const result = transaccion(() => {
      const current = read(usuario, input.scope);
      if (current.revision !== input.revision)
        throw new WorkflowError(
          "Las referencias cambiaron en otra ventana. Recarga antes de guardar.",
          409,
        );
      return guardarAjuste(key(usuario, input.scope), stateSchema, {
        revision: current.revision + 1,
        reference: input.reference,
      });
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorApi(error);
  }
}
