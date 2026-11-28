import assert from "node:assert/strict"
import test from "node:test"
import { GET } from "./[id]/route"

test("message route resolves the Postal provider and returns message details", async () => {
  const resolvedKeys: string[] = []
  let notificationFilters: unknown
  let notificationConfig: unknown
  let inspectedId: number | undefined
  const inspection = {
    message: {
      status: { status: "sent" },
      details: {
        rcpt_to: "customer@example.test",
        mail_from: "store@example.test",
        subject: "Test",
        message_id: "message@example.test",
        timestamp: 1,
        tag: "uhlhosting.medusa-notification-postal:postal-test",
      },
    },
    deliveries: [{ id: 7, status: "sent" }],
  }
  const req = {
    params: { id: "42" },
    scope: {
      resolve: (key: string) => {
        resolvedKeys.push(key)
        return {
          listNotifications: async (filters: unknown, config: unknown) => {
            notificationFilters = filters
            notificationConfig = config
            return [{ external_id: "42", provider_id: "postal" }]
          },
          notificationProviderService_: {
            retrieveProviderRegistration: () => ({
              inspectMessage: async (id: number) => {
                inspectedId = id
                return inspection
              },
            }),
          },
        }
      },
    },
  } as any
  const output: { status?: number; payload?: Record<string, unknown> } = {}
  const response = {
    status(status: number) {
      output.status = status
      return response
    },
    json(payload: Record<string, unknown>) {
      output.payload = payload
      return payload
    },
  }

  await GET(req, response as any)

  assert.deepEqual(resolvedKeys, ["notification", "notification"])
  assert.deepEqual(notificationFilters, { external_id: "42" })
  assert.deepEqual(notificationConfig, {
    select: ["external_id", "provider_id"],
    take: 2,
  })
  assert.equal(inspectedId, 42)
  assert.equal(output.status, 200)
  assert.deepEqual(output.payload, { id: 42, ...inspection })
})

test("message route rejects ids without a local Postal notification mapping", async () => {
  let inspected = false
  const req = {
    params: { id: "42" },
    scope: {
      resolve: () => ({
        listNotifications: async () => [],
        notificationProviderService_: {
          retrieveProviderRegistration: () => ({
            inspectMessage: async () => {
              inspected = true
            },
          }),
        },
      }),
    },
  } as any

  await assert.rejects(() => GET(req, {} as any), /Postal message not found/)
  assert.equal(inspected, false)
})

test("message route rejects mappings owned by another provider", async () => {
  let inspected = false
  const req = {
    params: { id: "42" },
    scope: {
      resolve: () => ({
        listNotifications: async () => [
          { external_id: "42", provider_id: "another-provider" },
        ],
        notificationProviderService_: {
          retrieveProviderRegistration: () => ({
            inspectMessage: async () => {
              inspected = true
            },
          }),
        },
      }),
    },
  } as any

  await assert.rejects(() => GET(req, {} as any), /Postal message not found/)
  assert.equal(inspected, false)
})

test("message route rejects a non-numeric Postal message id", async () => {
  const req = {
    params: { id: "message-42" },
    scope: { resolve: () => undefined },
  } as any

  await assert.rejects(
    () => GET(req, {} as any),
    /Postal message lookup requires a numeric message id/
  )
})

test("message route rejects an empty Postal message id", async () => {
  const req = {
    params: { id: "" },
    scope: { resolve: () => undefined },
  } as any

  await assert.rejects(
    () => GET(req, {} as any),
    /Postal message lookup requires a numeric message id/
  )
})
