import { z } from "zod";
export const postChannels = ["instagram", "facebook", "whatsapp"] as const;
export const postStyles = ["photo", "guide", "announcement"] as const;
export const postDraftSchema = z.object({
  title: z.string().trim().max(90).default(""),
  caption: z.string().max(2200).default(""),
  brand: z.string().trim().max(60).default(""),
  sources: z
    .array(
      z.object({
        url: z.url().refine((v) => /^https?:\/\//.test(v), "Usa un enlace http o https"),
        title: z.string().trim().min(1).max(160),
      }),
    )
    .max(30)
    .default([]),
  references: z
    .array(
      z.object({
        url: z.url().refine((v) => /^https?:\/\//.test(v)),
        note: z.string().trim().min(1).max(500),
      }),
    )
    .max(20)
    .default([]),
  candidateMediaIds: z.array(z.string().uuid()).max(20).default([]),
  mediaId: z.string().uuid().nullable().default(null),
  photoConfirmed: z.boolean().default(false),
  channel: z.enum(postChannels).default("instagram"),
  style: z.enum(postStyles).default("photo"),
  crop: z.object({ x: z.number().min(0).max(100).default(50), y: z.number().min(0).max(100).default(50), zoom: z.number().min(1).max(3).default(1) }).default({ x: 50, y: 50, zoom: 1 }),
  phase: z.number().int().min(0).max(5).default(0),
});
export type PostDraft = z.infer<typeof postDraftSchema>;
export const postStateSchema = z.object({
  revision: z.number().int().min(0).default(0),
  draft: postDraftSchema.default(() => postDraftSchema.parse({})),
  approvedHash: z.string().nullable().default(null),
  changeRequests: z.array(z.object({ reason: z.string().max(500), hash: z.string(), date: z.string() })).max(200).default([]),
  decisions: z
    .array(
      z.object({
        hash: z.string(),
        style: z.enum(postStyles),
        channel: z.enum(postChannels),
        reason: z.string(),
        date: z.string(),
      }),
    )
    .default([]),
});
export type PostState = z.infer<typeof postStateSchema>;
export const postRequestSchema = z.object({
  room: z.string().trim().min(1).max(160),
  revision: z.number().int().min(0),
  action: z.enum(["save", "approve", "new", "migrate", "request_changes"]),
  legacyRoom: z.string().trim().min(1).max(160).optional(),
  draft: postDraftSchema,
  reason: z.string().trim().max(500).default(""),
});

export const postDeliverySchema = z.object({
  id: z.string().uuid(),
  draft: postDraftSchema,
  hash: z.string(),
  date: z.string(),
  reason: z.string(),
});
export type PostDelivery = z.infer<typeof postDeliverySchema>;
