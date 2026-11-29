import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { toAbsoluteOrigin } from "../../../../modules/postal/origin"
import { getPostalWebhookToken } from "../../../../modules/postal/settings"
import type { AdminPostalWebhookUrlResponse } from "../../../../lib/postal-admin-api"

export type { AdminPostalWebhookUrlResponse }

// The callback URL embeds the webhook token and is meant to be pasted into
// Postal's dashboard, so its origin must come from trusted server
// configuration only (invariant 10). Request headers (Origin, Host,
// X-Forwarded-*) are caller-controlled — a forged or cross-origin admin
// request could otherwise make the Activity page display a tokenized URL on an
// attacker host. The bare token is never returned on its own, so the client
// has nothing to rebuild a URL from.
const getConfiguredBackendOrigin = () =>
  toAbsoluteOrigin(process.env.MEDUSA_BACKEND_URL) ||
  toAbsoluteOrigin(process.env.VITE_BACKEND_URL)

export const GET = async (
  _req: AuthenticatedMedusaRequest,
  res: MedusaResponse<AdminPostalWebhookUrlResponse>
) => {
  // The token is a secret sourced from the environment only (invariant 6).
  const token = getPostalWebhookToken()

  if (!token) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Postal webhook token is not configured. Set POSTAL_WEBHOOK_TOKEN in the backend environment."
    )
  }

  // The URL carries the token: no browser or proxy may cache it.
  res.setHeader("Cache-Control", "no-store, private, max-age=0")
  res.setHeader("Pragma", "no-cache")

  const path = `/postal/webhooks/${encodeURIComponent(token)}`
  const origin = getConfiguredBackendOrigin()

  res.json({
    webhook: {
      path,
      callback_url: origin ? new URL(path, origin).toString() : null,
    },
  })
}
