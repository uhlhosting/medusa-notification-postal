import { z } from "@medusajs/framework/zod"

// Paginated delivery activity. Fields and order are fixed server-side: the
// activity list is metadata-only (invariant 25), so callers cannot select
// columns.
export const AdminGetPostalWebhookEventsParams = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict()

export type AdminGetPostalWebhookEventsParamsType = z.infer<
  typeof AdminGetPostalWebhookEventsParams
>
