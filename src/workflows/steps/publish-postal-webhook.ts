import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import type { IEventBusModuleService } from "@medusajs/framework/types"
import { resolvePostalModule } from "../../modules/postal/constants"
import type PostalPluginModuleService from "../../modules/postal/service"

export type PublishPostalWebhookStepInput = { id: string }

export type PublishPostalWebhookStepResult = {
  id: string
  /** False when another worker owns the claim or the event is already published. */
  published: boolean
}

type PublicationService = Pick<
  PostalPluginModuleService,
  | "retrievePostalWebhookEvent"
  | "claimWebhookPublication"
  | "settleWebhookPublication"
>

type StepScope = { resolve: (key: string) => unknown }

const PUBLICATION_TIMEOUT_MS = 15_000

const emitWithTimeout = async (
  eventBus: Pick<IEventBusModuleService, "emit">,
  message: Parameters<IEventBusModuleService["emit"]>[0]
) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      eventBus.emit(message),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Postal webhook publication timed out")),
          PUBLICATION_TIMEOUT_MS
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Claims, emits and settles the bus publication of one recorded callback
 * (invariant 15). The event fields come from the persisted row. A failed emit
 * releases the claim for the minute job; a lost claim after a successful emit
 * is reported as such, and the next claimant re-emits the same stable id.
 */
export const publishPostalWebhookStepHandler = async (
  { id }: PublishPostalWebhookStepInput,
  { container }: { container: StepScope }
): Promise<StepResponse<PublishPostalWebhookStepResult>> => {
  const service: PublicationService = resolvePostalModule(container)
  const event = await service.retrievePostalWebhookEvent(id, {
    select: ["id", "event_type", "status", "message_id", "occurred_at"],
  })
  const owner = await service.claimWebhookPublication(id)
  if (!owner) {
    return new StepResponse({ id, published: false })
  }

  const eventBus = container.resolve(Modules.EVENT_BUS) as Pick<
    IEventBusModuleService,
    "emit"
  >

  try {
    await emitWithTimeout(eventBus, {
      name: `postal.${event.status}`,
      data: {
        id: event.id,
        event_type: event.event_type,
        status: event.status,
        message_id: event.message_id,
        occurred_at: event.occurred_at,
      },
    })
  } catch {
    try {
      await service.settleWebhookPublication(id, owner, false)
    } catch {
      // The claim expires on its own; the emit failure is what gets reported.
    }
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Postal webhook publication failed; durable retry pending"
    )
  }

  if (!(await service.settleWebhookPublication(id, owner, true))) {
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Postal webhook publication owner was lost after emission"
    )
  }

  return new StepResponse({ id, published: true })
}

export const publishPostalWebhookStep = createStep(
  "publish-postal-webhook",
  publishPostalWebhookStepHandler
)
