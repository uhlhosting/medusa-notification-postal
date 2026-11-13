import { z } from "@medusajs/framework/zod"
import {
  POSTAL_WEBHOOK_ACTIVITY_FIELDS,
  POSTAL_WEBHOOK_STATUSES,
} from "../../../../lib/postal-webhook-activity"

// Paginated delivery activity. Fields and order are fixed server-side: the
// activity list is metadata-only (invariant 25), so callers cannot select
// columns or sort by them.
export const AdminGetPostalWebhookEventsParams = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).default(0),
    q: z.string().trim().min(1).max(64).optional(),
    status: z.enum(POSTAL_WEBHOOK_STATUSES).optional(),
    event_type: z.string().trim().min(1).max(64).optional(),
  })
  .strict()

export type AdminGetPostalWebhookEventsParamsType = z.infer<
  typeof AdminGetPostalWebhookEventsParams
>

export const adminPostalWebhookEventsQueryConfig = {
  defaults: [...POSTAL_WEBHOOK_ACTIVITY_FIELDS],
  allowed: [...POSTAL_WEBHOOK_ACTIVITY_FIELDS],
  defaultLimit: 25,
  isList: true,
}
