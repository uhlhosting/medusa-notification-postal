import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  POSTAL_PROVIDER_ID,
  resolvePostalProvider,
} from "../../../../../providers/postal/resolve-provider"

type NotificationOwnershipRecord = {
  external_id?: string | null
  provider_id?: string | null
}

type NotificationLookupService = {
  listNotifications: (
    filters: { external_id: string },
    config: {
      select: string[]
      take: number
    }
  ) => Promise<NotificationOwnershipRecord[]>
}

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const id = String(req.params.id || "").trim()
  const numericId = Number.parseInt(id, 10)

  if (!id || !Number.isFinite(numericId) || String(numericId) !== id) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Postal message lookup requires a numeric message id"
    )
  }

  const notificationModule = req.scope.resolve(
    Modules.NOTIFICATION
  ) as NotificationLookupService
  const notifications = await notificationModule.listNotifications(
    { external_id: id },
    { select: ["external_id", "provider_id"], take: 2 }
  )
  const ownsMessage = notifications.some(
    (notification) =>
      notification.external_id === id &&
      notification.provider_id === POSTAL_PROVIDER_ID
  )

  if (!ownsMessage) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Postal message not found"
    )
  }

  // The provider performs the Postal-side tag check and response projection,
  // keeping credentials, ownership enforcement and transport in one layer.
  const service = resolvePostalProvider(req.scope)
  const inspection = await service.inspectMessage(numericId)

  return res.status(200).json({
    id: numericId,
    ...inspection,
  })
}
