import { model } from "@medusajs/framework/utils"

// Persisted Postal delivery/webhook events. Maps to the existing
// "postal_webhook_events" table (the model name is the table name). Medusa
// generates the ids; rows recorded before ids were generated keep their
// original `postal_webhook_*` ids.
const PostalWebhookEvent = model.define("postal_webhook_events", {
  id: model.id({ prefix: "pstlwh" }).primaryKey(),
  event_type: model.text(),
  status: model.text(),
  message_id: model.text().nullable(),
  replay_key: model.text().nullable(),
  published_at: model.dateTime().nullable(),
  publication_owner: model.text().nullable(),
  publication_expires_at: model.dateTime().nullable(),
  // Retained for database compatibility with pre-0.7.2 installations. New
  // events always write NULL and the forward migration redacts historic rows.
  recipient: model.text().nullable(),
  occurred_at: model.dateTime().nullable(),
  // New events store an empty object only. The column remains until a future
  // major migration can remove it without breaking older installations.
  payload: model.json(),
}).indexes([
  {
    name: "IDX_postal_webhook_replay_unique",
    on: ["replay_key"],
    unique: true,
  },
])

export default PostalWebhookEvent
