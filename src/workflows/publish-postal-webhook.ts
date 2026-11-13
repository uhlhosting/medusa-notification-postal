import {
  createWorkflow,
  WorkflowResponse,
  type ReturnWorkflow,
} from "@medusajs/framework/workflows-sdk"
import {
  publishPostalWebhookStep,
  type PublishPostalWebhookStepInput,
  type PublishPostalWebhookStepResult,
} from "./steps/publish-postal-webhook"

export type PublishPostalWebhookWorkflowInput = PublishPostalWebhookStepInput
export type PublishPostalWebhookWorkflowResult = PublishPostalWebhookStepResult

/**
 * Publishes one recorded Postal callback on the event bus. Run by the
 * `postal-webhook-publication` job for receipts whose publication failed or
 * whose claim expired.
 */
export const publishPostalWebhookWorkflow: ReturnWorkflow<
  PublishPostalWebhookWorkflowInput,
  PublishPostalWebhookWorkflowResult,
  []
> = createWorkflow(
  "publish-postal-webhook",
  function (input: PublishPostalWebhookWorkflowInput) {
    return new WorkflowResponse(publishPostalWebhookStep(input))
  }
)
