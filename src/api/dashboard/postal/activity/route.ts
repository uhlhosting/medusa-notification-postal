import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { resolvePostalModule } from "../../../../modules/postal/constants"
import { POSTAL_WEBHOOK_ACTIVITY_FIELDS } from "../../../../modules/postal/webhooks"
import type { PostalActivityQuery } from "./validators"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const service = resolvePostalModule(req.scope)
  const { limit, offset } = req.validatedQuery as PostalActivityQuery
  const [records, count] = await service.listAndCountPostalWebhookEvents(
    { created_at: { $gte: new Date(Date.now() - 30 * 86400000) } },
    { take: limit, skip: offset, order: { created_at: "DESC", id: "DESC" }, select: [...POSTAL_WEBHOOK_ACTIVITY_FIELDS] }
  )
  const events = records.map(({ id, event_type, status, message_id, occurred_at, created_at }) => ({ id, event_type, status, message_id, occurred_at, created_at }))
  res.setHeader("Cache-Control", "no-store")
  return res.status(200).json({ events, count, limit, offset })
}
