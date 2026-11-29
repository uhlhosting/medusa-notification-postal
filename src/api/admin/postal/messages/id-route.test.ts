import assert from "node:assert/strict"
import test from "node:test"
import { MedusaError } from "@medusajs/framework/utils"
import { POSTAL_WEBHOOK_TAG_PREFIX } from "../../../../modules/postal/webhooks"
import { PostalNotificationService } from "../../../../providers/postal/services/postal"
import { GET } from "./[id]/route"

type Notification = { external_id: string; provider_id: string }

const scopeWith = (provider: unknown, notifications: Notification[] = []) => {
  const listed: unknown[] = []
  return {
    listed,
    resolve: (key: string) => {
      if (key === "logger") return { warn() {} }
      assert.equal(key, "notification")
      return {
        listNotifications: async (filters: { external_id: string }, config: unknown) => {
          listed.push({ filters, config })
          return notifications.filter((n) => n.external_id === filters.external_id)
        },
        notificationProviderService_: {
          retrieveProviderRegistration: () => provider,
        },
      }
    },
  }
}

// The real provider projection, with the Postal calls stubbed.
const providerWith = (message: Record<string, unknown>, deliveries: unknown[] = []) => {
  const provider = Object.create(PostalNotificationService.prototype) as PostalNotificationService
  const calls: string[] = []
  Object.assign(provider, {
    getMessageDetails: async () => {
      calls.push("details")
      return message
    },
    getMessageDeliveries: async () => {
      calls.push("deliveries")
      return deliveries
    },
  })
  return { provider, calls }
}

const owned = [{ external_id: "42", provider_id: "postal" }]
const tag = `${POSTAL_WEBHOOK_TAG_PREFIX}order-placed`

const run = async (id: string, scope: unknown) => {
  let payload: any
  await GET({ params: { id }, scope } as any, {
    json(value: unknown) {
      payload = value
      return value
    },
  } as any)
  return payload
}

test("message route returns only allowlisted delivery fields for a plugin message", async () => {
  const { provider } = providerWith(
    {
      id: 42,
      token: "message-token",
      status: { status: "Sent", held: false },
      details: {
        rcpt_to: "customer@example.com",
        mail_from: "shop@example.com",
        subject: "Order",
        message_id: "<a@example.com>",
        timestamp: 1782648000.5,
        tag,
        size: "1024",
        bounce: false,
      },
      plain_body: "Reset: https://shop.example.com/reset?token=secret",
      raw_message: "raw",
    },
    [{ id: 7, status: "Sent", details: "250 OK", output: "ok", timestamp: 1, message: { id: 42 } }]
  )

  const payload = await run("42", scopeWith(provider, owned))

  assert.deepEqual(payload, {
    message: {
      id: 42,
      status: { status: "Sent" },
      details: {
        rcpt_to: "customer@example.com",
        mail_from: "shop@example.com",
        subject: "Order",
        message_id: "<a@example.com>",
        timestamp: 1782648000.5,
        tag,
      },
      deliveries: [{ id: 7, status: "Sent", details: "250 OK", output: "ok", timestamp: 1 }],
    },
  })
})

test("message route refuses an id with no local postal notification before calling Postal", async () => {
  for (const notifications of [[], [{ external_id: "42", provider_id: "other-provider" }]]) {
    const { provider, calls } = providerWith({ details: { tag } })
    await assert.rejects(
      run("42", scopeWith(provider, notifications)),
      (error: MedusaError) => error.type === MedusaError.Types.NOT_FOUND
    )
    assert.deepEqual(calls, [])
  }
})

test("message route refuses a Postal message without the plugin tag", async () => {
  const { provider, calls } = providerWith({ details: { tag: "other-app:order", subject: "x" } })
  await assert.rejects(
    run("42", scopeWith(provider, owned)),
    (error: MedusaError) => error.type === MedusaError.Types.NOT_FOUND
  )
  assert.deepEqual(calls, ["details"])
})

test("message route rejects non-numeric ids before resolving anything", async () => {
  for (const id of ["message-42", "", "042", "1.5"]) {
    await assert.rejects(
      run(id, {
        resolve: () => {
          throw new Error("must not resolve")
        },
      }),
      (error: MedusaError) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.INVALID_DATA,
      id
    )
  }
})

test("message route passes the provider's NOT_FOUND through", async () => {
  const notFound = async () => {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Postal message was not found")
  }
  const { provider } = providerWith({})
  Object.assign(provider, { getMessageDetails: notFound, getMessageDeliveries: notFound })

  await assert.rejects(
    run("42", scopeWith(provider, owned)),
    (error: MedusaError) => error.type === MedusaError.Types.NOT_FOUND
  )
})
