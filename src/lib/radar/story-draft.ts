import { z } from "zod";
import { guardarAjuste, leerAjuste } from "../granjas/ajustes";
import { transaccion } from "../granjas/db";
import { WorkflowError } from "../workflow";
import { storySchema, type Story } from "./story-model";

export const saveStorySchema = z.object({
  revision: z.number().int().nonnegative(),
  story: storySchema,
});
const stored = saveStorySchema.extend({ story: storySchema.nullable() });
const key = (user: string) => "laboratorio:story:" + JSON.stringify(user);
export const readStoryDraft = (user: string) =>
  leerAjuste(key(user), stored, { revision: 0, story: null });
export function saveStoryDraft(user: string, revision: number, story: Story) {
  return transaccion(() => {
    if (readStoryDraft(user).revision !== revision)
      throw new WorkflowError(
        "El borrador cambió en otra ventana. Volvé a abrir el Laboratorio para ver esa versión.",
        409,
      );
    return guardarAjuste(key(user), stored, { revision: revision + 1, story });
  });
}
