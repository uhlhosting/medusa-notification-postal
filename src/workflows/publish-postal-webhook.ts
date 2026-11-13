import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { resolvePostalModule } from "../modules/postal/constants"
import type { PostalWebhookStatus } from "../modules/postal/webhooks"
import { publishPostalWebhookEvent } from "./steps/record-postal-webhook"

const publishPostalWebhookStep = createStep(
  "publish-postal-webhook",
  async (id: string, { container }) => {
    const service = resolvePostalModule(container)
    const event = await service.retrievePostalWebhookEvent(id, {
      select: ["id", "event_type", "status", "message_id", "occurred_at"],
    })
    await publishPostalWebhookEvent(
      service,
      { ...event, status: event.status as PostalWebhookStatus },
      container
    )
    return new StepResponse({ id })
  }
)

export const publishPostalWebhookWorkflow = createWorkflow(
  "publish-postal-webhook",
  function (id: string) {
    return new WorkflowResponse(publishPostalWebhookStep(id))
  }
)
