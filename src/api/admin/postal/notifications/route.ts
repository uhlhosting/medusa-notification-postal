import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { POSTAL_PROVIDER_ID } from "../../../../providers/postal/resolve-provider"
import {
  POSTAL_NOTIFICATION_FIELDS,
  type AdminGetPostalNotificationsParamsType,
} from "./validators"

export type AdminPostalNotification = {
  id: string
  channel: string
  template: string | null
  status: string
  external_id: string | null
  provider_id: string | null
  created_at: string | Date
}

export type AdminPostalNotificationsResponse = {
  notifications: AdminPostalNotification[]
  count: number
  limit: number
  offset: number
}

// Escapes LIKE wildcards so `q` matches literally.
const toContainsPattern = (value: string) =>
  `%${value.replace(/[\\%_]/g, (match) => `\\${match}`)}%`

/**
 * Notifications sent through the Postal provider, newest first. Only delivery
 * state is selected: never recipients, template data or provider payloads.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, AdminGetPostalNotificationsParamsType>,
  res: MedusaResponse<AdminPostalNotificationsResponse>
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { limit, offset, q, status } = req.validatedQuery
  const pattern = q ? toContainsPattern(q) : null

  const { data, metadata } = await query.graph({
    entity: "notification",
    fields: [...POSTAL_NOTIFICATION_FIELDS],
    filters: {
      provider_id: POSTAL_PROVIDER_ID,
      ...(status ? { status } : {}),
      ...(pattern
        ? {
            $or: [
              { template: { $ilike: pattern } },
              { external_id: { $ilike: pattern } },
            ],
          }
        : {}),
    },
    pagination: {
      skip: offset,
      take: limit,
      order: { created_at: "DESC", id: "DESC" },
    },
  })

  res.json({
    notifications: data.map((notification) => ({
      id: notification.id,
      channel: notification.channel,
      template: notification.template ?? null,
      status: notification.status,
      external_id: notification.external_id ?? null,
      provider_id: notification.provider_id ?? null,
      created_at: notification.created_at,
    })),
    // `metadata` is always set when `pagination` is passed.
    count: metadata!.count,
    limit,
    offset,
  })
}
