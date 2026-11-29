import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { parsePostalMessageId } from "../../../../../providers/postal/message-id"
import {
  POSTAL_PROVIDER_ID,
  resolvePostalProvider,
} from "../../../../../providers/postal/resolve-provider"
import type { PostalMessageInspection } from "../../../../../providers/postal/services/postal"

export type AdminPostalMessageResponse = {
  message: PostalMessageInspection
}

type NotificationOwnershipService = {
  listNotifications: (
    filters: { external_id: string },
    config: { select: string[]; take: number }
  ) => Promise<Array<{ external_id?: string | null; provider_id?: string | null }>>
}

// Live inspection of one Postal message. Only ids this plugin sent can be
// opened: the route requires a local notification with that external_id for
// the `postal` provider before any Postal request, and the provider also
// requires the plugin tag (invariant 13). The provider returns an explicit
// allowlist of delivery fields, never bodies, raw source or Postal objects.
// An unknown or foreign id answers 404, a non-numeric one 400.
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<AdminPostalMessageResponse>
) => {
  const id = parsePostalMessageId(req.params.id)

  const notifications = await (
    req.scope.resolve(Modules.NOTIFICATION) as NotificationOwnershipService
  ).listNotifications(
    { external_id: String(id) },
    { select: ["external_id", "provider_id"], take: 2 }
  )
  const ownsMessage = notifications.some(
    (notification) =>
      notification.external_id === String(id) &&
      notification.provider_id === POSTAL_PROVIDER_ID
  )
  if (!ownsMessage) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Postal message not found")
  }

  const service = resolvePostalProvider(req.scope)
  res.json({ message: await service.inspectMessage(id) })
}
