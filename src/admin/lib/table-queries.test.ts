import test from "node:test"
import assert from "node:assert/strict"
import { NotificationStatus } from "@medusajs/framework/utils"
import { AdminGetPostalNotificationsParams } from "../../api/admin/postal/notifications/validators"
import { AdminGetPostalWebhookEventsParams } from "../../api/admin/postal/webhooks/validators"
import { NOTIFICATION_STATUSES } from "./postal-status"
import {
  ACTIVITY_PAGE_SIZE,
  toFilterValues,
  toNotificationsQuery,
  toWebhookEventsQuery,
} from "./table-queries"

const strip = (value: object) =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined))

test("the admin knows exactly the core notification statuses", () => {
  assert.deepEqual([...NOTIFICATION_STATUSES].sort(), Object.values(NotificationStatus).sort())
})

test("URL state becomes a query the strict notifications schema accepts", () => {
  const query = toNotificationsQuery({ offset: "40", q: " order ", status: '"failure"' })

  assert.deepEqual(strip(query), {
    limit: ACTIVITY_PAGE_SIZE,
    offset: 40,
    q: "order",
    status: "failure",
  })
  assert.equal(AdminGetPostalNotificationsParams.safeParse(strip(query)).success, true)
})

test("edited URLs never produce a query the server rejects", () => {
  const notifications = strip(
    toNotificationsQuery({ offset: "-3", q: "  ", status: '"sent"' })
  )
  const events = strip(
    toWebhookEventsQuery({ offset: "abc", q: "x".repeat(500), status: "bogus" })
  )

  assert.deepEqual(notifications, { limit: ACTIVITY_PAGE_SIZE, offset: 0 })
  assert.equal(AdminGetPostalNotificationsParams.safeParse(notifications).success, true)
  assert.equal(events.q, "x".repeat(64))
  assert.equal("status" in events, false)
  assert.equal(AdminGetPostalWebhookEventsParams.safeParse(events).success, true)
})

test("webhook status filters pass through when valid", () => {
  assert.equal(toWebhookEventsQuery({ status: '"bounced"' }).status, "bounced")
})

test("select filters accept a JSON list or a bare value", () => {
  assert.deepEqual(toFilterValues('["auth","ops"]'), ["auth", "ops"])
  assert.deepEqual(toFilterValues("auth"), ["auth"])
  assert.deepEqual(toFilterValues(undefined), [])
})
