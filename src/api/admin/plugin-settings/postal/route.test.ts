import test from "node:test"
import assert from "node:assert/strict"
import { GET } from "./route"

test("postal settings GET returns public settings without secrets", async () => {
  const previousEnv = {
    POSTAL_AUTH_TYPE: process.env.POSTAL_AUTH_TYPE,
    POSTAL_FROM: process.env.POSTAL_FROM,
    POSTAL_BASE_URL: process.env.POSTAL_BASE_URL,
    POSTAL_API_KEY: process.env.POSTAL_API_KEY,
    POSTAL_TEST_TO: process.env.POSTAL_TEST_TO,
    POSTAL_WEBHOOK_TOKEN: process.env.POSTAL_WEBHOOK_TOKEN,
  }

  process.env.POSTAL_AUTH_TYPE = "smtp-api"
  process.env.POSTAL_FROM = "noreply@example.com"
  process.env.POSTAL_BASE_URL = "https://postal.example.com"
  process.env.POSTAL_API_KEY = "postal-secret-api-key"
  process.env.POSTAL_TEST_TO = "customer@example.com"
  process.env.POSTAL_WEBHOOK_TOKEN = "postal-secret-webhook-token"

  try {
    const responseBody: any = {}
    const req = {
      scope: {
        resolve: (name: string) => {
          if (name === "query") {
            return {
              graph: async () => ({
                data: []
              })
            }
          }
          return null
        }
      },
    } as any
    const res = {
      json(payload: any) {
        assert.deepEqual(Object.keys(payload), ["settings"])
        responseBody.payload = payload.settings
        return payload
      },
    } as any

    await GET(req, res)

    assert.equal(responseBody.payload.provider_id, "postal")
    assert.equal(responseBody.payload.auth_type, "smtp-api")
    assert.equal(responseBody.payload.from, "noreply@example.com")
    assert.equal(responseBody.payload.base_url, "https://postal.example.com")
    assert.equal(responseBody.payload.test_to, "customer@example.com")
    assert.equal(responseBody.payload.api_key, "")
    assert.equal(responseBody.payload.webhook_token, "")
    assert.equal(responseBody.payload.configured.api_key, true)
    assert.equal(responseBody.payload.configured.webhook_token, true)
    // No secret material — not even masked hints — reaches the response.
    assert.equal("secret_hints" in responseBody.payload, false)
    assert.equal(
      JSON.stringify(responseBody.payload).includes("postal-secret"),
      false
    )
    assert.equal(responseBody.payload.pending_restart, false)
  } finally {
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
})

const callGet = async (rows: Array<Record<string, unknown>>) => {
  const responseBody: any = {}
  const req = {
    scope: {
      resolve: (name: string) =>
        name === "query" ? { graph: async () => ({ data: rows }) } : null,
    },
  } as any
  const res = {
    json(payload: any) {
      responseBody.payload = payload.settings
      return payload
    },
  } as any

  await GET(req, res)

  return responseBody.payload
}

test("postal settings GET reports no pending restart when nothing was saved", async () => {
  assert.equal((await callGet([])).pending_restart, false)
})

test("postal settings GET reports a pending restart until the boot loader clears it", async () => {
  const saved = {
    id: "postal",
    auth_type: "smtp-api",
    from_address: "saved@example.com",
    base_url: "https://saved.example.com",
    test_to: "",
  }

  assert.equal(
    (await callGet([{ ...saved, pending_restart: true }])).pending_restart,
    true
  )
  assert.equal(
    (await callGet([{ ...saved, pending_restart: false }])).pending_restart,
    false
  )
})

test("postal settings POST runs the save workflow with the body and returns public settings", async () => {
  const Module = require("node:module")
  const originalRequire = Module.prototype.require
  const runs: any[] = []
  Module.prototype.require = function (id: string) {
    if (id.includes("workflows/save-postal-settings")) {
      return {
        savePostalSettingsWorkflow: () => ({
          run: async (args: any) => {
            runs.push(args)
            return {
              result: {
                settings: {
                  provider_id: "postal",
                  auth_type: "smtp-api",
                  from: "saved@example.com",
                  base_url: "https://postal.example.com",
                  test_to: "",
                  api_key: "postal-secret-api-key",
                  webhook_token: "postal-secret-webhook-token",
                  configured: { from: true, api_key: true, base_url: true, webhook_token: true },
                },
                ready_for_test: true,
                validation_error: null,
              },
            }
          },
        }),
      }
    }
    return originalRequire.apply(this, arguments as any)
  }
  let POST: any
  try {
    delete require.cache[require.resolve("./route")]
    POST = require("./route").POST
  } finally {
    Module.prototype.require = originalRequire
  }

  const body = { from: "saved@example.com", base_url: "https://postal.example.com" }
  let payload: any
  await POST({ scope: {}, validatedBody: body } as any, {
    json(value: any) {
      payload = value
      return value
    },
  } as any)

  // Default throwOnError: a failed save rejects through the error handler.
  assert.deepEqual(runs, [{ input: body }])
  assert.deepEqual(Object.keys(payload), ["settings"])
  assert.equal(payload.settings.from, "saved@example.com")
  assert.equal(payload.settings.pending_restart, true)
  assert.equal(JSON.stringify(payload).includes("postal-secret"), false)
})

test("postal settings GET waits for the provider's boot acknowledgment before reading", async () => {
  const order: string[] = []
  let acknowledge!: (value: boolean) => void
  const bootAcknowledgment = new Promise<boolean>((resolve) => {
    acknowledge = resolve
  })
  const req = {
    scope: {
      resolve: (name: string) => {
        if (name === "notification") {
          return {
            notificationProviderService_: {
              retrieveProviderRegistration: () => {
                order.push("provider")
                return { bootAcknowledgment }
              },
            },
          }
        }
        if (name === "query") {
          return {
            graph: async () => {
              order.push("read")
              return { data: [{ id: "postal", auth_type: "smtp-api", from_address: "", base_url: "", test_to: "", pending_restart: false }] }
            },
          }
        }
        return null
      },
    },
  } as any
  let body: any
  const res = { json: (payload: any) => (body = payload) } as any

  const pending = GET(req, res)
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(order, ["provider"])

  order.push("acknowledged")
  acknowledge(true)
  await pending

  assert.deepEqual(order, ["provider", "acknowledged", "read"])
  assert.equal(body.settings.pending_restart, false)
})

test("postal settings GET still answers when the provider cannot be resolved", async () => {
  const warnings: string[] = []
  const req = {
    scope: {
      resolve: (name: string) => {
        if (name === "notification") {
          return {
            notificationProviderService_: {
              retrieveProviderRegistration: () => {
                throw new Error("not registered")
              },
            },
          }
        }
        if (name === "logger") {
          return { warn: (message: string) => warnings.push(message) }
        }
        if (name === "query") {
          return { graph: async () => ({ data: [] }) }
        }
        return null
      },
    },
  } as any
  let body: any
  const res = { json: (payload: any) => (body = payload) } as any

  await GET(req, res)

  assert.equal(body.settings.provider_id, "postal")
  assert.equal(warnings.length, 1)
})
