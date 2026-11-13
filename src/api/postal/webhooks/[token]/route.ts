import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { preparePostalWebhook } from "../../../../modules/postal/webhooks"
import { recordPostalWebhookWorkflow } from "../../../../workflows/record-postal-webhook"
import { toPostalWebhookResponse, type PostalWebhookResponse } from "./helpers"
import type { PostalWebhookBody } from "./validators"

// Public, token-authenticated Postal callback (invariants 8, 12, 15). The
// token, the optional signature and the body schema are enforced in
// middlewares.ts; only allowlisted metadata enters the workflow.
export const POST = async (
  req: MedusaRequest<PostalWebhookBody>,
  res: MedusaResponse<PostalWebhookResponse>
) => {
  const { result } = await recordPostalWebhookWorkflow(req.scope).run({
    input: preparePostalWebhook(req.validatedBody),
  })

  res.status(202).json(toPostalWebhookResponse(result))
}
