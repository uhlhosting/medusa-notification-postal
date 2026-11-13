import { z } from "zod"
import type { PostalSendTestBody } from "../../api/admin/postal/send-test/validators"
import type { AdminPostalSettingsResponse } from "../../lib/postal-admin-api"
import type { PostalTemplateName } from "../../lib/postal-template-examples"

// The limits of the strict server schema (send-test/validators.ts), mirrored
// so the form reports a problem next to its field instead of as a 400.
export const SEND_TEST_LIMITS = {
  email: 254,
  name: 255,
  subject: 998,
  body: 2_097_152,
  recipients: 50,
  headerKey: 78,
  headerValue: 998,
} as const

export type PostalSendTestFormMessages = {
  email: string
  emailList: string
  jsonObject: string
  headers: string
  recipientRequired: string
  tooLong: string
}

export const splitEmailList = (value: string) =>
  value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)

const isEmail = (value: string) =>
  value.length <= SEND_TEST_LIMITS.email && z.email().safeParse(value).success

const isEmailList = (value: string) => {
  const entries = splitEmailList(value)

  return entries.length <= SEND_TEST_LIMITS.recipients && entries.every(isEmail)
}

const parseJsonObject = (value: string): Record<string, unknown> | null => {
  const trimmed = value.trim()

  if (!trimmed) {
    return {}
  }

  try {
    const parsed: unknown = JSON.parse(trimmed)

    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

const isHeaderObject = (value: string) => {
  const parsed = parseJsonObject(value)

  return (
    parsed !== null &&
    Object.entries(parsed).every(
      ([key, header]) =>
        key.length <= SEND_TEST_LIMITS.headerKey &&
        typeof header === "string" &&
        header.length <= SEND_TEST_LIMITS.headerValue
    )
  )
}

/**
 * Where a test without `to` goes: the default test recipient, else the
 * sender, exactly as the server resolves it (resolvePostalTestRecipients).
 */
export const getDefaultTestRecipient = (
  settings: Pick<AdminPostalSettingsResponse["settings"], "test_to" | "from">
) => settings.test_to || settings.from || null

/** Fields on the Message tab; every other field lives on the Advanced tab. */
export const SEND_TEST_MESSAGE_FIELDS = [
  "template",
  "to",
  "subject",
  "text",
  "html",
] as const

/**
 * The send-test form schema. Lists and JSON objects are typed as text and
 * validated here; `toPostalSendTestPayload` turns them into the request body.
 * Without a default recipient (`hasDefaultRecipient`: neither a default test
 * recipient nor a sender is configured), `to` is required, as the server
 * would reject the request.
 */
export const createPostalSendTestFormSchema = (
  messages: PostalSendTestFormMessages,
  options: { templates: [PostalTemplateName, ...PostalTemplateName[]]; hasDefaultRecipient: boolean }
) => {
  const emailList = z
    .string()
    .refine((value) => isEmailList(value), messages.emailList)

  return z.object({
    template: z.enum(options.templates),
    to: emailList.refine(
      (value) => options.hasDefaultRecipient || splitEmailList(value).length > 0,
      messages.recipientRequired
    ),
    subject: z.string().trim().max(SEND_TEST_LIMITS.subject, messages.tooLong),
    text: z.string().max(SEND_TEST_LIMITS.body, messages.tooLong),
    html: z.string().max(SEND_TEST_LIMITS.body, messages.tooLong),
    from_name: z.string().trim().max(SEND_TEST_LIMITS.name, messages.tooLong),
    reply_to: z
      .string()
      .trim()
      .refine((value) => value === "" || isEmail(value), messages.email),
    cc: emailList,
    bcc: emailList,
    headers: z.string().refine(isHeaderObject, messages.headers),
    custom_args: z
      .string()
      .refine((value) => parseJsonObject(value) !== null, messages.jsonObject),
    metadata: z
      .string()
      .refine((value) => parseJsonObject(value) !== null, messages.jsonObject),
  })
}

export type PostalSendTestFormValues = z.infer<
  ReturnType<typeof createPostalSendTestFormSchema>
>

export const getEmptySendTestValues = (
  template: PostalTemplateName
): PostalSendTestFormValues => ({
  template,
  to: "",
  subject: "",
  text: "",
  html: "",
  from_name: "",
  reply_to: "",
  cc: "",
  bcc: "",
  headers: "",
  custom_args: "",
  metadata: "",
})

const optional = (value: string) => value.trim() || undefined

const toRecipients = (value: string) => {
  const entries = splitEmailList(value)

  if (entries.length === 0) {
    return undefined
  }

  return entries.length === 1 ? entries[0] : entries
}

const toList = (value: string) => {
  const entries = splitEmailList(value)

  return entries.length ? entries : undefined
}

const toObject = (value: string) => {
  const parsed = parseJsonObject(value)

  return parsed && Object.keys(parsed).length ? parsed : undefined
}

/**
 * The request body for `POST /admin/postal/send-test`. Empty fields are left
 * out, so the server applies its own defaults: the default test recipient and
 * the template's subject and example body.
 */
export const toPostalSendTestPayload = (
  values: PostalSendTestFormValues
): PostalSendTestBody => ({
  template: values.template,
  to: toRecipients(values.to),
  subject: optional(values.subject),
  text: values.text.trim() ? values.text : undefined,
  html: values.html.trim() ? values.html : undefined,
  from_name: optional(values.from_name),
  reply_to: optional(values.reply_to),
  cc: toList(values.cc),
  bcc: toList(values.bcc),
  headers: toObject(values.headers) as Record<string, string> | undefined,
  custom_args: toObject(values.custom_args),
  metadata: toObject(values.metadata),
})
