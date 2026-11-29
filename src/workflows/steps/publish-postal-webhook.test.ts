import test from "node:test"
import assert from "node:assert/strict"
import { MedusaError } from "@medusajs/framework/utils"
import { publishPostalWebhookStepHandler } from "./publish-postal-webhook"

type Options = {
  owner?: string | null
  emit?: () => Promise<void>
  settle?: (success: boolean) => Promise<boolean>
}

const makeContainer = ({
  owner = "owner-1",
  emit = async () => {},
  settle = async () => true,
}: Options = {}) => {
  const emitted: Array<{ name: string; data: Record<string, unknown> }> = []
  const settled: boolean[] = []
  const service = {
    retrievePostalWebhookEvent: async (id: string) => ({
      id,
      event_type: "message.sent",
      status: "sent",
      message_id: "28638",
      occurred_at: null,
    }),
    claimWebhookPublication: async () => owner,
    settleWebhookPublication: async (_id: string, _owner: string, success: boolean) => {
      settled.push(success)
      return settle(success)
    },
  }
  const container = {
    resolve: (key: string) => {
      if (key === "postalPlugin") return service
      if (key === "event_bus") {
        return {
          emit: async (message: { name: string; data: Record<string, unknown> }) => {
            emitted.push(message)
            await emit()
          },
        }
      }
      return null
    },
  }

  return { container, emitted, settled }
}

test("publishes the persisted event once and settles it", async () => {
  const { container, emitted, settled } = makeContainer()

  const { output } = await publishPostalWebhookStepHandler(
    { id: "pstlwh_1" },
    { container }
  )

  assert.deepEqual(output, { id: "pstlwh_1", published: true })
  assert.deepEqual(emitted, [
    {
      name: "postal.sent",
      data: {
        id: "pstlwh_1",
        event_type: "message.sent",
        status: "sent",
        message_id: "28638",
        occurred_at: null,
      },
    },
  ])
  assert.deepEqual(settled, [true])
})

test("does not emit when another worker holds the claim or it is published", async () => {
  const { container, emitted } = makeContainer({ owner: null })

  const { output } = await publishPostalWebhookStepHandler(
    { id: "pstlwh_1" },
    { container }
  )

  assert.deepEqual(output, { id: "pstlwh_1", published: false })
  assert.equal(emitted.length, 0)
})

test("a failed emit releases the claim and reports a pending retry", async () => {
  const { container, settled } = makeContainer({
    emit: async () => {
      throw new Error("bus down")
    },
  })

  await assert.rejects(
    publishPostalWebhookStepHandler({ id: "pstlwh_1" }, { container }),
    (error: unknown) =>
      MedusaError.isMedusaError(error) &&
      error.type === MedusaError.Types.UNEXPECTED_STATE &&
      error.message === "Postal webhook publication failed; durable retry pending"
  )
  assert.deepEqual(settled, [false])
})

test("a failing release does not replace the emit failure", async () => {
  const { container } = makeContainer({
    emit: async () => {
      throw new Error("bus down")
    },
    settle: async () => {
      throw new Error("database down")
    },
  })

  await assert.rejects(
    publishPostalWebhookStepHandler({ id: "pstlwh_1" }, { container }),
    (error: unknown) =>
      MedusaError.isMedusaError(error) &&
      error.message === "Postal webhook publication failed; durable retry pending"
  )
})

test("a claim lost after a successful emit is a conflict, not a failed emit", async () => {
  const { container, settled, emitted } = makeContainer({
    settle: async () => false,
  })

  await assert.rejects(
    publishPostalWebhookStepHandler({ id: "pstlwh_1" }, { container }),
    (error: unknown) =>
      MedusaError.isMedusaError(error) &&
      error.type === MedusaError.Types.CONFLICT
  )
  assert.equal(emitted.length, 1)
  // The success settle is not followed by a failure settle.
  assert.deepEqual(settled, [true])
})
