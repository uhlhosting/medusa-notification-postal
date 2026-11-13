import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { resolvePostalModule } from "../modules/postal/constants"
import { publishPostalWebhookWorkflow } from "../workflows/publish-postal-webhook"

// Recovers callback receipts whose bus publication failed or whose claim
// expired. Bounded per run so one slow bus cannot stall the scheduler.
const BATCH_SIZE = 100
const RUN_BUDGET_MS = 30_000

export default async function postalWebhookPublication(
  container: MedusaContainer
) {
  const service = resolvePostalModule(container)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const records = await service.listPostalWebhookEvents(
    {
      published_at: null,
      $or: [
        { publication_owner: null },
        { publication_expires_at: { $lte: new Date() } },
      ],
    },
    {
      select: ["id"],
      take: BATCH_SIZE,
      order: { updated_at: "ASC", id: "ASC" },
    }
  )
  const deadline = Date.now() + RUN_BUDGET_MS

  for (const record of records) {
    if (Date.now() >= deadline) break

    try {
      await publishPostalWebhookWorkflow(container).run({ input: { id: record.id } })
    } catch (error) {
      // Ids and sanitized MedusaError messages only; never callback content.
      logger.warn(
        `[postal] Webhook publication for ${record.id} remains pending: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }
}

export const config = {
  name: "postal-webhook-publication",
  schedule: "* * * * *",
}
