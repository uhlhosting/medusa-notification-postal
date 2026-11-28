import {
  authenticate,
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction
} from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { MedusaError } from "@medusajs/framework/utils"
import { timingSafeEqual } from "node:crypto"

import { postalSettingsSchema } from "./admin/plugin-settings/postal/validators"
import { postalSendTestSchema } from "./admin/postal/send-test/validators"
import { postalWebhookSchema } from "./postal/webhooks/[token]/validators"
import { postalActivityQuerySchema } from "./dashboard/postal/activity/validators"
import { authenticateDashboardPostalActivity, POSTAL_ACTIVITY_MATCHER } from "../lib/dashboard-postal-capability"
import {
  hasValidPostalSignature,
  POSTAL_SIGNATURE_256_HEADER,
  POSTAL_SIGNATURE_HEADER,
  resolvePostalWebhookPublicKey,
} from "../modules/postal/webhook-signature"

export const postalWebhookListSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
})
export type PostalWebhookListQuery = z.infer<typeof postalWebhookListSchema>

const normalizeToken = (value: unknown) =>
  typeof value === "string" ? value.trim() : ""

export const authenticatePostalWebhook = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  const providedToken = normalizeToken(req.params.token)
  const expectedToken = normalizeToken(process.env.POSTAL_WEBHOOK_TOKEN)

  if (!providedToken || !expectedToken) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Invalid Postal webhook token"
    )
  }

  const providedBuffer = Buffer.from(providedToken)
  const expectedBuffer = Buffer.from(expectedToken)

  if (
    !providedBuffer.length ||
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Invalid Postal webhook token"
    )
  }

  next()
}

const readHeader = (req: MedusaRequest, name: string) => {
  const values: string[] = []
  const rawHeaders = Array.isArray(req.rawHeaders) ? req.rawHeaders : []

  for (let index = 0; index + 1 < rawHeaders.length; index += 2) {
    if (rawHeaders[index].toLowerCase() === name) {
      values.push(rawHeaders[index + 1])
    }
  }

  if (values.length) {
    return values.length === 1 ? values[0] : values
  }

  return req.headers[name]
}

// Optional second gate behind the URL token: when POSTAL_WEBHOOK_PUBLIC_KEY is
// set, the request must carry a valid Postal RSA signature over the exact raw
// body bytes. Never verify against re-serialized JSON — Postal's Ruby `to_json`
// output differs from `JSON.stringify`. An unparseable key throws
// UNEXPECTED_STATE (500, logged) so a misconfiguration fails closed.
export const verifyPostalWebhookSignature = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) => {
  const configuredKey = process.env.POSTAL_WEBHOOK_PUBLIC_KEY?.trim()

  if (!configuredKey) {
    return next()
  }

  const key = resolvePostalWebhookPublicKey(configuredKey)
  const rawBody = req.rawBody

  if (
    !Buffer.isBuffer(rawBody) ||
    !hasValidPostalSignature(
      rawBody,
      {
        signature256: readHeader(req, POSTAL_SIGNATURE_256_HEADER),
        signature: readHeader(req, POSTAL_SIGNATURE_HEADER),
      },
      key
    )
  ) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Invalid Postal webhook signature"
    )
  }

  next()
}

// Invariant 4: every Postal admin route requires an authenticated Medusa admin
// user. One definition so a route cannot be added with a weaker set.
const authenticateAdmin = () =>
  authenticate("user", ["session", "bearer", "api-key"])

export default defineMiddlewares({
  routes: [
    {
      matcher: POSTAL_ACTIVITY_MATCHER,
      middlewares: [authenticateDashboardPostalActivity],
    },
    {
      matcher: POSTAL_ACTIVITY_MATCHER,
      method: "GET",
      middlewares: [validateAndTransformQuery(postalActivityQuerySchema, {})],
    },
    {
      matcher: "/admin/postal/health",
      method: "GET",
      middlewares: [authenticateAdmin()],
    },
    {
      matcher: "/admin/postal/messages/:id",
      method: "GET",
      middlewares: [authenticateAdmin()],
    },
    {
      matcher: "/admin/postal/webhooks",
      method: "GET",
      middlewares: [
        authenticateAdmin(),
        validateAndTransformQuery(postalWebhookListSchema, {}),
      ],
    },
    {
      matcher: "/admin/postal/webhook-url",
      method: "GET",
      middlewares: [authenticateAdmin()],
    },
    {
      matcher: "/admin/plugin-settings/postal",
      method: "GET",
      middlewares: [authenticateAdmin()],
    },
    {
      matcher: "/admin/plugin-settings/postal",
      method: "POST",
      middlewares: [
        authenticateAdmin(),
        validateAndTransformBody(postalSettingsSchema),
      ],
    },
    {
      matcher: "/admin/postal/send-test",
      method: "POST",
      middlewares: [
        authenticateAdmin(),
        validateAndTransformBody(postalSendTestSchema),
      ],
    },
    {
      matcher: "/postal/webhooks/:token",
      method: "POST",
      // preserveRawBody exposes the exact bytes Postal signed as req.rawBody.
      bodyParser: { sizeLimit: "512kb", preserveRawBody: true },
      middlewares: [
        authenticatePostalWebhook,
        verifyPostalWebhookSignature,
        validateAndTransformBody(postalWebhookSchema)
      ],
    },
  ],
})
