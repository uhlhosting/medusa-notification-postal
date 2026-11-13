import test from "node:test"
import assert from "node:assert/strict"
import { GET } from "./route"
import { AdminGetPostalWebhookEventsParams } from "./validators"

const createResponse = () => {
  const response: { body?: any } = {}
  return {
    response,
    res: {
      json(payload: unknown) {
        response.body = payload
        return payload
      },
    } as any,
  }
}

test("webhook activity query is strict, paginated and bounded", () => {
  assert.deepEqual(AdminGetPostalWebhookEventsParams.parse({}), { limit: 25, offset: 0 })
  assert.deepEqual(
    AdminGetPostalWebhookEventsParams.parse({ limit: "100", offset: "50" }),
    { limit: 100, offset: 50 }
  )
  assert.deepEqual(
    AdminGetPostalWebhookEventsParams.parse({ q: " 42 ", status: "bounced", event_type: "message.bounced" }),
    { limit: 25, offset: 0, q: "42", status: "bounced", event_type: "message.bounced" }
  )
  for (const query of [{ limit: 0 }, { limit: 101 }, { offset: -1 }, { limit: 1.5 }, { fields: "recipient" }, { order: "recipient" }, { status: "opened" }, { q: "" }, { q: "x".repeat(65) }, { recipient: "a@example.com" }]) {
    assert.equal(AdminGetPostalWebhookEventsParams.safeParse(query).success, false)
  }
})

test("admin webhook route applies status, event type and message id filters", async () => {
  let filters: unknown
  const service = {
    listAndCountPostalWebhookEvents: async (filter: unknown) => {
      filters = filter
      return [[], 0]
    },
  }
  const { res, response } = createResponse()

  await GET(
    {
      scope: { resolve: () => service },
      validatedQuery: { limit: 25, offset: 0, q: "4_2%", status: "failed", event_type: "message.delivery_failed" },
    } as any,
    res
  )

  assert.deepEqual(filters, {
    status: "failed",
    event_type: "message.delivery_failed",
    message_id: { $ilike: "%4\\_2\\%%" },
  })
  assert.deepEqual(response.body, { events: [], count: 0, limit: 25, offset: 0 })
})

test("admin webhook route lists and counts redacted activity through the module service", async () => {
  let filters: unknown
  let config: any
  const service = {
    listAndCountPostalWebhookEvents: async (filter: unknown, options: unknown) => {
      filters = filter
      config = options
      return [
        [
          {
            id: "pstlwh_1",
            event_type: "message.sent",
            status: "sent",
            message_id: "1",
            recipient: "recipient@example.com",
            occurred_at: "2026-06-28T12:00:00.000Z",
            created_at: "2026-06-28T12:01:00.000Z",
            payload: { private: true },
          },
        ],
        41,
      ]
    },
  }
  const { res, response } = createResponse()

  await GET(
    {
      scope: { resolve: () => service },
      validatedQuery: { limit: 20, offset: 40 },
    } as any,
    res
  )

  assert.deepEqual(filters, {})
  assert.deepEqual(config, {
    select: ["id", "event_type", "status", "message_id", "occurred_at", "created_at"],
    skip: 40,
    take: 20,
    order: { created_at: "DESC", id: "DESC" },
  })
  assert.deepEqual(response.body, {
    events: [
      {
        id: "pstlwh_1",
        event_type: "message.sent",
        status: "sent",
        message_id: "1",
        occurred_at: "2026-06-28T12:00:00.000Z",
        created_at: "2026-06-28T12:01:00.000Z",
      },
    ],
    count: 41,
    limit: 20,
    offset: 40,
  })
})

test("admin webhook route surfaces a missing module instead of an empty list", async () => {
  const { res } = createResponse()

  await assert.rejects(
    GET(
      { scope: { resolve: () => undefined }, validatedQuery: { limit: 25, offset: 0 } } as any,
      res
    ),
    /Postal module is not registered/
  )
})

test("admin webhook route lets database errors reach the error handler", async () => {
  const { res } = createResponse()
  const service = {
    listAndCountPostalWebhookEvents: async () => {
      throw new Error("database unavailable")
    },
  }

  await assert.rejects(
    GET(
      { scope: { resolve: () => service }, validatedQuery: { limit: 25, offset: 0 } } as any,
      res
    ),
    /database unavailable/
  )
})
