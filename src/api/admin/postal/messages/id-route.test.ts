import assert from "node:assert/strict"
import test from "node:test"
import { MedusaError } from "@medusajs/framework/utils"
import { GET } from "./[id]/route"

const scopeWith = (provider: unknown) => ({
  resolve: (key: string) => {
    assert.equal(key, "notification")
    return {
      notificationProviderService_: {
        retrieveProviderRegistration: () => provider,
      },
    }
  },
})

test("message route resolves the Postal provider and returns only the delivery state", async () => {
  let payload: any
  await GET(
    {
      params: { id: "42" },
      scope: scopeWith({
        getMessageDetails: async (id: number) => ({
          id,
          token: "message-token",
          status: { status: "Sent" },
          details: { subject: "Test" },
          plain_body: "Reset: https://shop.example.com/reset?token=secret",
          html_body: "<a href=\"https://shop.example.com/reset?token=secret\">Reset</a>",
          raw_message: "raw",
          headers: { "x-reset": "secret" },
        }),
        getMessageDeliveries: async (id: number) => [{ id: 7, status: "Sent", message: id }],
      }),
    } as any,
    {
      json(value: unknown) {
        payload = value
        return value
      },
    } as any
  )

  assert.deepEqual(payload, {
    message: {
      id: 42,
      status: { status: "Sent" },
      details: { subject: "Test" },
      deliveries: [{ id: 7, status: "Sent", message: 42 }],
    },
  })
})

test("message route rejects non-numeric ids before resolving the provider", async () => {
  for (const id of ["message-42", "", "042", "1.5"]) {
    await assert.rejects(
      () =>
        GET(
          {
            params: { id },
            scope: {
              resolve: () => {
                throw new Error("must not resolve")
              },
            },
          } as any,
          {} as any
        ),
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

  await assert.rejects(
    GET(
      {
        params: { id: "42" },
        scope: scopeWith({ getMessageDetails: notFound, getMessageDeliveries: notFound }),
      } as any,
      { json: () => undefined } as any
    ),
    (error: MedusaError) => error.type === MedusaError.Types.NOT_FOUND
  )
})
