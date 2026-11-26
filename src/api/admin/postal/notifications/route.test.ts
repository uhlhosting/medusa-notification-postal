import test from "node:test"
import assert from "node:assert/strict"
import { GET } from "./route"
import {
  AdminGetPostalNotificationsParams,
  POSTAL_NOTIFICATION_FIELDS,
} from "./validators"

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

const createQuery = (rows: Array<Record<string, unknown>>, count: number) => {
  const calls: any[] = []
  return {
    calls,
    scope: {
      resolve: (key: string) => {
        assert.equal(key, "query")
        return {
          graph: async (input: unknown) => {
            calls.push(input)
            return { data: rows, metadata: { count, skip: 0, take: 20 } }
          },
        }
      },
    },
  }
}

test("Postal notification query is strict, paginated and bounded", () => {
  assert.deepEqual(AdminGetPostalNotificationsParams.parse({}), { limit: 20, offset: 0 })
  assert.deepEqual(
    AdminGetPostalNotificationsParams.parse({ limit: "100", offset: "40", q: " order ", status: "failure" }),
    { limit: 100, offset: 40, q: "order", status: "failure" }
  )
  for (const query of [{ limit: 0 }, { limit: 101 }, { offset: -1 }, { status: "sent" }, { q: "" }, { fields: "to" }, { order: "to" }, { provider_id: "other" }, { channel: "sms" }]) {
    assert.equal(AdminGetPostalNotificationsParams.safeParse(query).success, false, JSON.stringify(query))
  }
})

test("Postal notifications select delivery state of the Postal provider only, newest first", async () => {
  const { calls, scope } = createQuery(
    [
      {
        id: "noti_1",
        channel: "email",
        template: "order-placed",
        status: "success",
        external_id: "42",
        provider_id: "postal",
        created_at: "2026-11-13T10:00:00.000Z",
        to: "private@example.com",
        data: { secret: true },
      },
    ],
    61
  )
  const { res, response } = createResponse()

  await GET({ scope, validatedQuery: { limit: 20, offset: 40 } } as any, res)

  assert.deepEqual(calls[0], {
    entity: "notification",
    fields: [...POSTAL_NOTIFICATION_FIELDS],
    filters: { provider_id: "postal" },
    pagination: { skip: 40, take: 20, order: { created_at: "DESC", id: "DESC" } },
  })
  assert.equal(POSTAL_NOTIFICATION_FIELDS.some((field) => ["to", "from", "data", "provider_data"].includes(field)), false)
  assert.deepEqual(response.body, {
    notifications: [
      {
        id: "noti_1",
        channel: "email",
        template: "order-placed",
        status: "success",
        external_id: "42",
        provider_id: "postal",
        created_at: "2026-11-13T10:00:00.000Z",
      },
    ],
    count: 61,
    limit: 20,
    offset: 40,
  })
})

test("Postal notifications search template and external id literally and filter by status", async () => {
  const { calls, scope } = createQuery([], 0)
  const { res } = createResponse()

  await GET(
    { scope, validatedQuery: { limit: 20, offset: 0, q: "50%_off", status: "failure" } } as any,
    res
  )

  assert.deepEqual(calls[0].filters, {
    provider_id: "postal",
    status: "failure",
    $or: [
      { template: { $ilike: "%50\\%\\_off%" } },
      { external_id: { $ilike: "%50\\%\\_off%" } },
    ],
  })
})

test("Postal notifications let query errors reach the error handler", async () => {
  const scope = {
    resolve: () => ({
      graph: async () => {
        throw new Error("database unavailable")
      },
    }),
  }

  await assert.rejects(
    GET({ scope, validatedQuery: { limit: 20, offset: 0 } } as any, createResponse().res),
    /database unavailable/
  )
})
