import {
  getPostalTemplateOptions,
  type PostalTemplateName,
} from "../../lib/postal-template-examples"

export const POSTAL_TEMPLATE_AUDIENCES = [
  "auth",
  "commerce",
  "ops",
  "shared",
] as const
export type PostalTemplateAudience = (typeof POSTAL_TEMPLATE_AUDIENCES)[number]

export type PostalTemplateSource = "medusa" | "plugin" | "project"

/**
 * Machine data of one built-in template. Every human-readable text (label,
 * purpose, content inputs) is a translation keyed by the template name:
 * `templates.items.<name>.*` in the `postal` namespace.
 */
export type PostalTemplateReference = {
  audience: PostalTemplateAudience
  source: PostalTemplateSource
  /** The Medusa events the template answers; empty for "any event". */
  events: string[]
}

export type PostalTemplateReferenceRow = PostalTemplateReference & {
  template: PostalTemplateName
}

// Keyed by the registry's own name type, so a template added to the registry
// without a reference entry fails the typecheck.
export const POSTAL_TEMPLATE_REFERENCE: Record<
  PostalTemplateName,
  PostalTemplateReference
> = {
  default: { audience: "shared", source: "plugin", events: [] },
  "postal-test": {
    audience: "ops",
    source: "plugin",
    events: ["postal.example.test"],
  },
  "postal-admin-test": {
    audience: "ops",
    source: "plugin",
    events: ["postal.admin.test_send"],
  },
  "order-placed": {
    audience: "commerce",
    source: "medusa",
    events: ["order.placed"],
  },
  "admin-invite": {
    audience: "auth",
    source: "medusa",
    events: ["invite.created", "invite.resent"],
  },
  "password-reset": {
    audience: "auth",
    source: "medusa",
    events: ["auth.password_reset"],
  },
  "email-verification": {
    audience: "auth",
    source: "medusa",
    events: ["auth.verification_requested"],
  },
  welcome: {
    audience: "commerce",
    source: "medusa",
    events: ["user.created"],
  },
  "abandoned-cart": {
    audience: "commerce",
    source: "project",
    events: ["cart.abandoned"],
  },
  "restock-available": {
    audience: "commerce",
    source: "project",
    events: ["restock.available"],
  },
}

/**
 * The notification fields the provider reads, the same for every template
 * (AGENTS.md invariant 2): Medusa's own fields plus the Postal extras in
 * `provider_data`. An inner list means "one of".
 */
export const POSTAL_NOTIFICATION_FIELDS = {
  required: [
    ["to"],
    ["channel"],
    ["content.subject"],
    ["content.html", "content.text"],
  ],
  optional: [
    ["template"],
    ["from"],
    ["attachments"],
    ["trigger_type"],
    ["resource_type"],
    ["resource_id"],
    ["receiver_id"],
    ["idempotency_key"],
    ["provider_data.from_name"],
    ["provider_data.reply_to"],
    ["provider_data.cc"],
    ["provider_data.bcc"],
    ["provider_data.headers"],
    ["provider_data.custom_args"],
  ],
} as const satisfies Record<"required" | "optional", readonly (readonly string[])[]>

/** Templates an operator can send as a test; `default` is preview-only. */
export const getSendablePostalTemplates = (): PostalTemplateName[] =>
  getPostalTemplateOptions().map((option) => option.value)

export const isSendablePostalTemplate = (
  value: string | null | undefined
): value is PostalTemplateName =>
  getSendablePostalTemplates().some((name) => name === value)

// Rows follow the registry's configured order; the `default` fallback is
// documented too and closes the list.
export const getPostalTemplateReferenceRows =
  (): PostalTemplateReferenceRow[] =>
    [...getSendablePostalTemplates(), "default" as const].map((template) => ({
      template,
      ...POSTAL_TEMPLATE_REFERENCE[template],
    }))
