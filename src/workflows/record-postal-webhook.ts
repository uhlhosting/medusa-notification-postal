import {
  createWorkflow,
  transform,
  when,
  WorkflowResponse,
  type ReturnWorkflow,
} from "@medusajs/framework/workflows-sdk"
import type {
  PreparedPostalWebhook,
  RecordedPostalWebhookEvent,
} from "../modules/postal/webhooks"
import { publishPostalWebhookStep } from "./steps/publish-postal-webhook"
import { recordPostalWebhookEventStep } from "./steps/record-postal-webhook"

export type RecordPostalWebhookWorkflowInput = PreparedPostalWebhook

/**
 * Records a Postal callback, then publishes it on the event bus. A replayed
 * callback re-attempts publication, so callback retries recover a failed
 * emission (invariant 15). The execution is stored for seven days, which is
 * why its input is metadata only. It must never be declared `idempotent`: a
 * replay has to run again.
 */
export const recordPostalWebhookWorkflow: ReturnWorkflow<
  RecordPostalWebhookWorkflowInput,
  RecordedPostalWebhookEvent | null,
  []
> = createWorkflow(
  { name: "record-postal-webhook", store: true, retentionTime: 604800 },
  function (payload: RecordPostalWebhookWorkflowInput) {
    const event = recordPostalWebhookEventStep(payload)

    when({ event }, ({ event }) => event !== null).then(() => {
      publishPostalWebhookStep(
        transform({ event }, ({ event }) => ({ id: event!.id }))
      )
    })

    return new WorkflowResponse(event)
  }
)
