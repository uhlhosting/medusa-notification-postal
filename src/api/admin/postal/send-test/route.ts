import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { generateEntityId } from "@medusajs/framework/utils"
import {
  sendPostalTestWorkflow,
  type SendPostalTestWorkflowResult,
} from "../../../../workflows/send-postal-test"
import type { PostalSendTestBody } from "./validators"

export type AdminPostalSendTestResponse = {
  /** The workflow transaction id, also the send's `workflow_run_id`. */
  workflow_run_id: string
  /** The recipients as the caller sent them, or the resolved ones. */
  to: string | string[]
  delivery: SendPostalTestWorkflowResult["delivery"]
}

export const POST = async (
  req: AuthenticatedMedusaRequest<PostalSendTestBody>,
  res: MedusaResponse<AdminPostalSendTestResponse>
) => {
  const body = req.validatedBody
  // One unique id for the workflow transaction and the trace metadata, so the
  // send can be matched to its execution in Settings > Workflows and a fresh
  // test is never deduplicated against an earlier one (invariant 16).
  const runId = generateEntityId(undefined, "postaltest")

  const { result } = await sendPostalTestWorkflow(req.scope).run({
    input: {
      ...body,
      run_id: runId,
    },
    context: { transactionId: runId },
  })

  res.json({
    workflow_run_id: runId,
    to: body.to ?? result.delivery.to,
    delivery: result.delivery,
  })
}
