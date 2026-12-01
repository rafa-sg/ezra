import { z } from "zod";
export const characterReferenceSchema = z.object({
  name: z.string().trim().max(80).default(""),
  instructions: z.string().trim().max(600).default(""),
  mediaIds: z.array(z.string().uuid()).max(3).default([]),
});
export type CharacterReference = z.infer<typeof characterReferenceSchema>;
