import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { generateEntityId } from "@medusajs/framework/utils"
import { sendPostalTestWorkflow } from "../../../../workflows/send-postal-test"
import type { PostalSendTestBody } from "./validators"

export const POST = async (
  req: AuthenticatedMedusaRequest<PostalSendTestBody>,
  res: MedusaResponse
) => {
  const body = req.validatedBody
  // One id for the workflow transaction and the trace metadata, so the send
  // can be matched to its execution in Settings > Workflows.
  const runId = generateEntityId(undefined, "postaltest")

  const { result } = await sendPostalTestWorkflow(req.scope).run({
    input: {
      ...body,
      run_id: runId,
    },
    context: { transactionId: runId },
  })

  return res.status(200).json({
    success: true,
    workflow_run_id: runId,
    to: body.to ?? result.delivery.to,
    delivery: result.delivery,
  })
}
