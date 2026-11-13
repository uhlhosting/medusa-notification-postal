import assert from "node:assert/strict"
import test from "node:test"
import { GET } from "./route"

const createResponse = () => {
  const output: { status: number; payload?: Record<string, any> } = { status: 200 }
  const response = {
    status(status: number) {
      output.status = status
      return response
    },
    json(payload: Record<string, any>) {
      output.payload = payload
      return payload
    },
  }

  return { output, response }
}

const scopeWithLookup = (retrieveProviderRegistration: () => unknown) => ({
  resolve: (key: string) => {
    if (key === "logger") {
      return { warn: () => undefined }
    }

    assert.equal(key, "notification")
    return { notificationProviderService_: { retrieveProviderRegistration } }
  },
})

const scopeWithRegistry = (provider: unknown) => scopeWithLookup(() => provider)

test("health route reports the resolved Postal provider as active", async () => {
  const { output, response } = createResponse()

  await GET(
    {
      scope: scopeWithRegistry({
        getHealthSnapshot: () => ({ auth_type: "smtp-api", mode: "api" }),
      }),
    } as any,
    response as any
  )

  assert.equal(output.status, 200)
  assert.deepEqual(output.payload, {
    health: { status: "ok", auth_type: "smtp-api", mode: "api" },
  })
})

test("health route reports a missing provider as unavailable", async () => {
  const { output, response } = createResponse()

  await GET({ scope: scopeWithRegistry(undefined) } as any, response as any)

  assert.equal(output.status, 503)
  assert.deepEqual(output.payload, { health: { status: "unavailable" } })
})

// @medusajs/notification throws a plain Error for an unregistered provider or
// one whose constructor failed; health must still answer 503 (invariant 18).
test("health route reports a provider the registry cannot resolve as unavailable", async () => {
  const { output, response } = createResponse()

  await GET(
    {
      scope: scopeWithLookup(() => {
        throw new Error("Unable to retrieve the notification provider with id: postal")
      }),
    } as any,
    response as any
  )

  assert.equal(output.status, 503)
  assert.deepEqual(output.payload, { health: { status: "unavailable" } })
})

test("health route lets unexpected errors reach the error handler", async () => {
  const { response } = createResponse()

  await assert.rejects(
    GET(
      {
        scope: scopeWithRegistry({
          getHealthSnapshot: () => {
            throw new Error("snapshot failed")
          },
        }),
      } as any,
      response as any
    ),
    /snapshot failed/
  )
  await assert.rejects(
    GET(
      {
        scope: {
          resolve: () => {
            throw new Error("container failure")
          },
        },
      } as any,
      response as any
    ),
    /container failure/
  )
})
