import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { generateEntityId } from "@medusajs/framework/utils"
import { sendPostalTestWorkflow } from "../../../../workflows/send-postal-test"
import type { PostalSendTestBody } from "./validators"
import type { AdminPostalSendTestResponse } from "../../../../lib/postal-admin-api"

export type { AdminPostalSendTestResponse }

export const POST = async (
  req: AuthenticatedMedusaRequest<PostalSendTestBody>,
  res: MedusaResponse<AdminPostalSendTestResponse>
) => {
  const body = req.validatedBody
  // One unique id for the workflow transaction and the idempotency keys, so
  // the send can be matched to its stored execution in Settings > Workflows
  // and a fresh test is never deduplicated against an earlier one
  // (invariant 16).
  const runId = generateEntityId(undefined, "postaltest")

  const { result } = await sendPostalTestWorkflow(req.scope).run({
    input: {
      ...body,
      run_id: runId,
    },
    context: { transactionId: runId },
  })

  res.json({
    transaction_id: runId,
    to: body.to ?? result.delivery.to,
    delivery: result.delivery,
  })
}
