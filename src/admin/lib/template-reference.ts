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
    events: ["admin.postal.test"],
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
    events: ["customer.password_reset"],
  },
  "email-verification": {
    audience: "auth",
    source: "medusa",
    events: ["customer.email_verification"],
  },
  welcome: {
    audience: "commerce",
    source: "medusa",
    events: ["customer.welcome"],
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
 * The `provider_data` contract the provider enforces for every template
 * (AGENTS.md invariant 2). An inner list means "one of".
 */
export const POSTAL_PROVIDER_DATA_FIELDS = {
  required: [["subject"], ["html", "text"]],
  optional: [
    ["workflow_event"],
    ["workflow_run_id"],
    ["from_name"],
    ["reply_to"],
    ["cc"],
    ["bcc"],
    ["headers"],
    ["custom_args"],
    ["metadata"],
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
