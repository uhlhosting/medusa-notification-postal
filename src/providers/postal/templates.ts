import { MedusaError } from "@medusajs/framework/utils"

export type PostalTemplateContent = {
  subject?: string | null
  html?: string | null
  text?: string | null
}

export type PostalSenderIdentity = {
  from?: string
  from_name?: string
  reply_to?: string
}

export type PostalResolvedTemplate = {
  template_name: string
  subject: string
  html: string
  text: string
}

const HTML_ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&#39;": "'",
  "&quot;": "\"",
}

const RAW_TEXT_ELEMENTS = ["style", "script"]

/**
 * Plain-text rendering of an HTML body: tags removed, `<style>`/`<script>`
 * contents dropped, common entities decoded and whitespace collapsed. A single
 * linear pass, so '<'-heavy input cannot cause catastrophic backtracking.
 */
export const stripHtml = (html: string): string => {
  const source = String(html)
  const lower = source.toLowerCase()
  const out: string[] = []
  let index = 0

  while (index < source.length) {
    const open = source.indexOf("<", index)
    if (open === -1) {
      out.push(source.slice(index))
      break
    }

    out.push(source.slice(index, open), " ")
    const close = source.indexOf(">", open + 1)
    if (close === -1) {
      break
    }

    const element = RAW_TEXT_ELEMENTS.find(
      (name) =>
        lower.startsWith(name, open + 1) &&
        !/[a-z0-9-]/.test(lower.charAt(open + 1 + name.length))
    )
    if (element) {
      const end = lower.indexOf(`</${element}`, close + 1)
      const endClose = end === -1 ? -1 : source.indexOf(">", end)
      index = endClose === -1 ? source.length : endClose + 1
      continue
    }

    index = close + 1
  }

  return out
    .join("")
    .replace(/&(?:nbsp|amp|lt|gt|#39|quot);/gi, (entity) => HTML_ENTITIES[entity.toLowerCase()] ?? entity)
    .replace(/\s+/g, " ")
    .trim()
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

/**
 * A minimal HTML part for text-only content, so clients that prefer HTML
 * still render it. Escaped, unbranded and carrying no content of its own.
 */
const wrapTextAsHtml = (subject: string, text: string) => {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("\n    ")

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body>
    ${paragraphs}
  </body>
</html>`
}

/**
 * The message a notification sends. The caller supplies the content: a
 * subject plus an HTML or text body. A missing text part is derived from the
 * HTML and a missing HTML part wraps the text. The template name is only a
 * label (it becomes the Postal tag); nothing is ever substituted for missing
 * content, so a notification without a body fails instead of mailing a
 * placeholder to a real recipient.
 */
export const resolvePostalTemplate = (
  template: string | null | undefined,
  content: PostalTemplateContent
): PostalResolvedTemplate => {
  const subject = content.subject?.trim() || ""
  const html = content.html?.trim() || ""
  const providedText = content.text?.trim() || ""

  if (!subject || (!html && !providedText)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Postal notification requires a subject and an html or text body in content or provider_data"
    )
  }

  const text = providedText || stripHtml(html)

  return {
    template_name: template?.trim() || "default",
    subject,
    html: html || wrapTextAsHtml(subject, text),
    text,
  }
}

export const normalizePostalCustomArgs = (
  customArgs?: Record<string, unknown>
) => {
  if (!customArgs || typeof customArgs !== "object") {
    return {}
  }

  return Object.entries(customArgs).reduce<Record<string, string>>(
    (acc, [key, value]) => {
      if (value === undefined || value === null) {
        return acc
      }

      if (
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "boolean"
      ) {
        return acc
      }

      const normalizedKey = String(key)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "")

      if (!normalizedKey) {
        return acc
      }

      acc[`X-Postal-Custom-Arg-${normalizedKey}`] = String(value)
      return acc
    },
    {}
  )
}

export const resolvePostalSender = (
  identity: PostalSenderIdentity = {},
  fallbackFrom = ""
) => {
  const from = String(identity.from || fallbackFrom || "").trim()
  const fromName = String(identity.from_name || "").trim()
  const replyTo = String(identity.reply_to || "").trim()

  const formattedFrom = fromName ? `${fromName} <${from}>` : from

  return {
    from: formattedFrom,
    reply_to: replyTo || undefined,
  }
}
