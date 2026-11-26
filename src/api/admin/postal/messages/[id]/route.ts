import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { parsePostalMessageId } from "../../../../../providers/postal/message-id"
import { resolvePostalProvider } from "../../../../../providers/postal/resolve-provider"

export type AdminPostalMessageResponse = {
  message: {
    id: number
    status: Record<string, unknown> | null
    details: Record<string, unknown> | null
    deliveries: Record<string, unknown>[]
  }
}

const pickObject = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

// Live inspection of one Postal message. The route delegates to the resolved
// provider (invariant 13): no second Postal client, no credentials here. An
// unknown id answers 404, a non-numeric one 400. Only the delivery state
// (`status`, `details`) is returned, never the message bodies or raw source.
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<AdminPostalMessageResponse>
) => {
  const id = parsePostalMessageId(req.params.id)
  const service = resolvePostalProvider(req.scope)

  const [message, deliveries] = await Promise.all([
    service.getMessageDetails(id),
    service.getMessageDeliveries(id),
  ])

  res.json({
    message: {
      id,
      status: pickObject(message.status),
      details: pickObject(message.details),
      deliveries,
    },
  })
}
