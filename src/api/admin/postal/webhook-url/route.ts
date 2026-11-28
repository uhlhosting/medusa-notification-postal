import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { resolvePostalModule } from "../../../../modules/postal/constants"
import { toAbsoluteOrigin } from "../../../../modules/postal/origin"
import {
  getPostalSettings,
  type PostalSettingService,
} from "../../../../modules/postal/settings"

// The callback URL embeds the webhook token and is meant to be pasted into
// Postal's dashboard, so its origin must come from trusted server
// configuration only. Request headers (Origin, Host, X-Forwarded-*) are
// caller-controlled — a forged or cross-origin admin request could otherwise
// make the Activity page display a tokenized URL on an attacker host.
const getConfiguredBackendOrigin = () =>
  toAbsoluteOrigin(process.env.MEDUSA_BACKEND_URL) ||
  toAbsoluteOrigin(process.env.VITE_BACKEND_URL)

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  res.setHeader("Cache-Control", "no-store, private, max-age=0")
  res.setHeader("Pragma", "no-cache")

  const service = resolvePostalModule<PostalSettingService>(req.scope)
  const settings = await getPostalSettings(service)
  const token = String(settings.webhook_token || "").trim()
  const origin = getConfiguredBackendOrigin()

  if (!token) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Postal webhook token is not configured. Set POSTAL_WEBHOOK_TOKEN in the backend environment."
    )
  }

  // One encoded path segment: a token holding "/", "?", "#" or "%" (common in
  // base64 secrets) would otherwise split the path, cut the token short or
  // fail to decode, and every callback to the copied URL would be rejected.
  // Express decodes the segment back into req.params.token.
  const path = `/postal/webhooks/${encodeURIComponent(token)}`

  return res.status(200).json({
    token,
    path,
    callback_url: origin ? new URL(path, origin).toString() : null,
  })
}
