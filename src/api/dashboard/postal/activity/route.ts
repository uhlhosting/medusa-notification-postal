import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { resolvePostalModule } from "../../../../modules/postal/constants"
import {
  POSTAL_WEBHOOK_ACTIVITY_FIELDS,
  type PostalWebhookActivity,
} from "../../../../modules/postal/webhooks"
import type { PostalActivityQuery } from "./validators"

const RETENTION_FLOOR_MS = 30 * 24 * 60 * 60 * 1000

export type DashboardPostalActivityResponse = {
  events: PostalWebhookActivity[]
  count: number
  limit: number
  offset: number
}

// Capability-only server-to-server surface (invariant 23). The global
// middleware authenticates the assertion and sets `Cache-Control: no-store`.
export async function GET(
  req: MedusaRequest<unknown, PostalActivityQuery>,
  res: MedusaResponse<DashboardPostalActivityResponse>
) {
  const service = resolvePostalModule(req.scope)
  const { limit, offset } = req.validatedQuery
  const [records, count] = await service.listAndCountPostalWebhookEvents(
    { created_at: { $gte: new Date(Date.now() - RETENTION_FLOOR_MS) } },
    {
      take: limit,
      skip: offset,
      order: { created_at: "DESC", id: "DESC" },
      select: [...POSTAL_WEBHOOK_ACTIVITY_FIELDS],
    }
  )

  res.json({
    events: records.map(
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
