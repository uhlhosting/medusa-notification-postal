import {
  authenticate,
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { timingSafeEqual } from "node:crypto"

import { postalSettingsSchema } from "./admin/plugin-settings/postal/validators"
import { postalSendTestSchema } from "./admin/postal/send-test/validators"
import { postalWebhookSchema } from "./postal/webhooks/[token]/validators"
import { postalActivityQuerySchema } from "./dashboard/postal/activity/validators"
import {
  AdminGetPostalWebhookEventsParams,
  adminPostalWebhookEventsQueryConfig,
} from "./admin/postal/webhooks/validators"
import {
  AdminGetPostalNotificationsParams,
  adminPostalNotificationsQueryConfig,
} from "./admin/postal/notifications/validators"
import { authenticateDashboardPostalActivity, POSTAL_ACTIVITY_MATCHER } from "../lib/dashboard-postal-capability"
import {
  hasValidPostalSignature,
  POSTAL_SIGNATURE_256_HEADER,
  POSTAL_SIGNATURE_HEADER,
  resolvePostalWebhookPublicKey,
} from "../modules/postal/webhook-signature"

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
      MedusaError.Types.UNAUTHORIZED,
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
      MedusaError.Types.UNAUTHORIZED,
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
      MedusaError.Types.UNAUTHORIZED,
      "Invalid Postal webhook signature"
    )
  }

  next()
}

// Invariant 4: every Postal admin route requires an authenticated Medusa admin
// user. One definition so a route cannot be added with a weaker set.
const authenticateAdmin = () =>
  authenticate("user", ["session", "bearer", "api-key"])

// A test send may carry an html and a text body of up to 2 MiB each (see
// send-test/validators.ts); the default 100 kB JSON limit would reject it
// with 413 before validation.
export const POSTAL_SEND_TEST_BODY_LIMIT = "5mb"

export default defineMiddlewares({
  routes: [
    {
      matcher: POSTAL_ACTIVITY_MATCHER,
      middlewares: [authenticateDashboardPostalActivity],
    },
    {
      matcher: POSTAL_ACTIVITY_MATCHER,
      methods: ["GET"],
      middlewares: [validateAndTransformQuery(postalActivityQuerySchema, {})],
    },
    {
      matcher: "/admin/postal/health",
      methods: ["GET"],
      middlewares: [authenticateAdmin()],
    },
    {
      matcher: "/admin/postal/messages/:id",
      methods: ["GET"],
      middlewares: [authenticateAdmin()],
    },
    {
      matcher: "/admin/postal/notifications",
      methods: ["GET"],
      middlewares: [
        authenticateAdmin(),
        validateAndTransformQuery(
          AdminGetPostalNotificationsParams,
          adminPostalNotificationsQueryConfig
        ),
      ],
    },
    {
      matcher: "/admin/postal/webhooks",
      methods: ["GET"],
      middlewares: [
        authenticateAdmin(),
        validateAndTransformQuery(
          AdminGetPostalWebhookEventsParams,
          adminPostalWebhookEventsQueryConfig
        ),
      ],
    },
    {
      matcher: "/admin/postal/webhook-url",
      methods: ["GET"],
      middlewares: [authenticateAdmin()],
    },
    {
      matcher: "/admin/plugin-settings/postal",
      methods: ["GET"],
      middlewares: [authenticateAdmin()],
    },
    {
      matcher: "/admin/plugin-settings/postal",
      methods: ["POST"],
      middlewares: [
        authenticateAdmin(),
        validateAndTransformBody(postalSettingsSchema),
      ],
    },
    {
      matcher: "/admin/postal/send-test",
      methods: ["POST"],
      bodyParser: { sizeLimit: POSTAL_SEND_TEST_BODY_LIMIT },
      middlewares: [
        authenticateAdmin(),
        validateAndTransformBody(postalSendTestSchema),
      ],
    },
    {
      matcher: "/postal/webhooks/:token",
      methods: ["POST"],
      // preserveRawBody exposes the exact bytes Postal signed as req.rawBody.
      bodyParser: { sizeLimit: "512kb", preserveRawBody: true },
      middlewares: [
        authenticatePostalWebhook,
        verifyPostalWebhookSignature,
        validateAndTransformBody(postalWebhookSchema),
      ],
    },
  ],
})
