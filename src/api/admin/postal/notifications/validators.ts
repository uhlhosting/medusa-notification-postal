import { z } from "@medusajs/framework/zod"
import { NotificationStatus } from "@medusajs/framework/utils"

/**
 * Delivery-state fields of a Postal notification. Recipients (`to`, `from`),
 * template data and provider payloads are never selected (invariant 25).
 */
export const POSTAL_NOTIFICATION_FIELDS = [
  "id",
  "channel",
  "template",
  "status",
  "external_id",
  "provider_id",
  "created_at",
] as const

export const AdminGetPostalNotificationsParams = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).default(0),
    q: z.string().trim().min(1).max(200).optional(),
    status: z.nativeEnum(NotificationStatus).optional(),
  })
  .strict()

export type AdminGetPostalNotificationsParamsType = z.infer<
  typeof AdminGetPostalNotificationsParams
>

export const adminPostalNotificationsQueryConfig = {
  defaults: [...POSTAL_NOTIFICATION_FIELDS],
  allowed: [...POSTAL_NOTIFICATION_FIELDS],
  defaultLimit: 20,
  isList: true,
}
