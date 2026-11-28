import { z } from "@medusajs/framework/zod"
import { isSafePostalBaseUrl } from "../../../../modules/postal/base-url"

const optionalEmail = z.string().trim().max(254).refine(
  (value) => !value || z.string().email().safeParse(value).success,
  "Must be a valid email address"
)

const optionalHttpUrl = z.string().trim().max(2048).refine((value) => {
  return !value || isSafePostalBaseUrl(value)
}, "Must use http or https without credentials, query, fragment or control characters")

export const postalSettingsDataSchema = z.object({
  auth_type: z.literal("smtp-api").optional(),
  from: optionalEmail.optional(),
  base_url: optionalHttpUrl.optional(),
  test_to: optionalEmail.optional(),
}).strict()

export const postalSettingsSchema = z.object({
  action: z.literal("save"),
  settings: postalSettingsDataSchema,
}).strict()

export type PostalSettingsBody = z.infer<typeof postalSettingsSchema>
