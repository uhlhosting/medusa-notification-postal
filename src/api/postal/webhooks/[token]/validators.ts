import { z } from "@medusajs/framework/zod"

// Postal posts `{ event, timestamp, payload, uuid }`. Older and test callbacks
// send a bare event hash, so every key is optional and unknown keys pass
// through, but a present envelope key must have the right type.
export const postalWebhookSchema = z
  .object({
    event: z.string().min(1).max(64).optional(),
    uuid: z.string().max(200).optional(),
    timestamp: z.number().finite().optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough()

export type PostalWebhookBody = z.infer<typeof postalWebhookSchema>
