import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { resolvePostalModule } from "../../../../modules/postal/constants"
import {
  POSTAL_WEBHOOK_ACTIVITY_FIELDS,
  type PostalWebhookActivity,
} from "../../../../modules/postal/webhooks"
import type { AdminGetPostalWebhookEventsParamsType } from "./validators"

export type AdminPostalWebhookEventsResponse = {
  events: PostalWebhookActivity[]
  count: number
  limit: number
  offset: number
}

export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, AdminGetPostalWebhookEventsParamsType>,
  res: MedusaResponse<AdminPostalWebhookEventsResponse>
) => {
  const service = resolvePostalModule(req.scope)
  const { limit, offset } = req.validatedQuery

  const [events, count] = await service.listAndCountPostalWebhookEvents(
    {},
    {
      select: [...POSTAL_WEBHOOK_ACTIVITY_FIELDS],
      skip: offset,
      take: limit,
      order: { created_at: "DESC", id: "DESC" },
    }
  )

  res.json({
    events: events.map(
      ({ id, event_type, status, message_id, occurred_at, created_at }) => ({
        id,
        event_type,
        status,
        message_id,
        occurred_at,
        created_at,
      })
    ),
    count,
    limit,
    offset,
  })
}
