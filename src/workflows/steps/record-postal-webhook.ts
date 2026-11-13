import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { resolvePostalModule } from "../../modules/postal/constants"
import {
  recordPreparedPostalWebhookEvent,
  type PreparedPostalWebhook,
} from "../../modules/postal/webhooks"

/**
 * Persists one prepared callback as a durable receipt, or returns null when
 * the plugin options ignore it. A replay returns the existing row. There is
 * no compensation: the receipt must survive a failed publication so the
 * minute job can recover it (invariant 15).
 */
export const recordPostalWebhookEventStepHandler = async (
  payload: PreparedPostalWebhook,
  { container }: { container: { resolve: (key: string) => unknown } }
) => {
  const service = resolvePostalModule(container)
  const { ignore_engagement_webhooks } = await service.getPluginOptions()
  const event = await recordPreparedPostalWebhookEvent(service, payload, {
    ignoreEngagement: ignore_engagement_webhooks,
  })

  return new StepResponse(event)
}

export const recordPostalWebhookEventStep = createStep(
  "record-postal-webhook-event",
  recordPostalWebhookEventStepHandler
)
