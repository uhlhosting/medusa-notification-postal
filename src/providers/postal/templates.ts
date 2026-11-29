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

type RawTextTag = "style" | "script"

const isHtmlWhitespace = (value?: string) =>
  value === " " ||
  value === "\t" ||
  value === "\n" ||
  value === "\r" ||
  value === "\f"

const isHtmlTagNameCharacter = (value?: string) => {
  if (!value) {
    return false
  }

  const code = value.charCodeAt(0)
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    value === ":" ||
    value === "-"
  )
}

const readRawTextTag = (
  value: string,
  tagStart: number,
  tagEnd: number
): RawTextTag | null => {
  let cursor = tagStart + 1
  while (cursor < tagEnd && isHtmlWhitespace(value[cursor])) {
    cursor += 1
  }
  if (value[cursor] === "/" || value[cursor] === "!" || value[cursor] === "?") {
    return null
  }

  const nameStart = cursor
  while (cursor < tagEnd && isHtmlTagNameCharacter(value[cursor])) {
    cursor += 1
  }
  const tagName = value.slice(nameStart, cursor).toLowerCase()
  return tagName === "style" || tagName === "script" ? tagName : null
}

const closesRawTextTag = (
  value: string,
  tagStart: number,
  rawTextTag: RawTextTag
) => {
  if (value[tagStart] !== "<" || value[tagStart + 1] !== "/") {
    return false
  }

  let cursor = tagStart + 2
  while (isHtmlWhitespace(value[cursor])) {
    cursor += 1
  }
  const nameEnd = cursor + rawTextTag.length
  return (
    value.slice(cursor, nameEnd).toLowerCase() === rawTextTag &&
    (value[nameEnd] === ">" || isHtmlWhitespace(value[nameEnd]))
  )
}

const readHtmlCommentEnd = (value: string, tagStart: number) => {
  if (
    value[tagStart + 1] !== "!" ||
    value[tagStart + 2] !== "-" ||
    value[tagStart + 3] !== "-"
  ) {
    return null
  }

  // "-->" and "--!>" both close a comment, and the search starts inside
  // "<!--" so "<!-->" and "<!--->" close at once, as in the WHATWG tokenizer.
  // The cursor only moves forward, so the scan stays linear.
  let cursor = tagStart + 2
  for (;;) {
    const dashes = value.indexOf("--", cursor)
    if (dashes === -1) {
      return value.length
    }
    if (value[dashes + 2] === ">") {
      return dashes + 3
    }
    // "<!--!>" stays open: the opener's own dashes never start "--!>".
    if (
      dashes >= tagStart + 4 &&
      value[dashes + 2] === "!" &&
      value[dashes + 3] === ">"
    ) {
      return dashes + 4
    }
    cursor = dashes + 1
  }
}

type HtmlTagScanState =
  | "tag-name"
  | "before-attribute-name"
  | "attribute-name"
  | "after-attribute-name"
  | "before-attribute-value"
  | "single-quoted-value"
  | "double-quoted-value"
  | "unquoted-value"

const UNTERMINATED_QUOTE = -2

const findHtmlTagEnd = (value: string, tagStart: number) => {
  let state: HtmlTagScanState = "tag-name"

  for (let cursor = tagStart + 1; cursor < value.length; cursor += 1) {
    const char = value[cursor]

    if (state === "single-quoted-value" || state === "double-quoted-value") {
      const quote = state === "single-quoted-value" ? "'" : "\""
      if (char === quote) {
        state = "before-attribute-name"
      }
      continue
    }

    if (state === "unquoted-value") {
      if (char === ">") {
        return cursor
      }
      if (isHtmlWhitespace(char)) {
        state = "before-attribute-name"
      }
      continue
    }

    if (char === ">") {
      return cursor
    }

    if (state === "tag-name") {
      if (isHtmlWhitespace(char) || char === "/") {
        state = "before-attribute-name"
      }
      continue
    }

    if (state === "before-attribute-name") {
      if (isHtmlWhitespace(char) || char === "/") {
        continue
      }
      state = "attribute-name"
      continue
    }

    if (state === "attribute-name") {
      if (isHtmlWhitespace(char)) {
        state = "after-attribute-name"
      } else if (char === "/") {
        state = "before-attribute-name"
      } else if (char === "=") {
        state = "before-attribute-value"
      }
      continue
    }

    if (state === "after-attribute-name") {
      if (isHtmlWhitespace(char)) {
        continue
      }
      state =
        char === "="
          ? "before-attribute-value"
          : char === "/"
            ? "before-attribute-name"
            : "attribute-name"
      continue
    }

    if (isHtmlWhitespace(char)) {
      continue
    }
    if (char === "'") {
      state = "single-quoted-value"
    } else if (char === "\"") {
      state = "double-quoted-value"
    } else {
      state = "unquoted-value"
    }
  }

  return state === "single-quoted-value" || state === "double-quoted-value"
    ? UNTERMINATED_QUOTE
    : -1
}

const scanHtmlText = (value: string): string => {
  const text: string[] = []
  let cursor = 0
  let rawTextTag: RawTextTag | null = null
  let quoteAware = true

  // All searches start at the monotonically increasing cursor. Malformed or
  // unterminated tags therefore require one bounded scan, not repeated suffix
  // rescans from every possible match position.
  while (cursor < value.length) {
    if (rawTextTag) {
      if (!closesRawTextTag(value, cursor, rawTextTag)) {
        cursor += 1
        continue
      }

      const tagEnd = value.indexOf(">", cursor + 2)
      if (tagEnd === -1) {
        break
      }
      text.push(" ")
      rawTextTag = null
      cursor = tagEnd + 1
      continue
    }

    const tagStart = value.indexOf("<", cursor)
    if (tagStart === -1) {
      text.push(value.slice(cursor))
      break
    }
    text.push(value.slice(cursor, tagStart), " ")

    const commentEnd = readHtmlCommentEnd(value, tagStart)
    if (commentEnd !== null) {
      cursor = commentEnd
      continue
    }

    let tagEnd = quoteAware
      ? findHtmlTagEnd(value, tagStart)
      : value.indexOf(">", tagStart + 1)
    if (tagEnd === UNTERMINATED_QUOTE) {
      // A quote left open ran to the end of the input. Fall back to the first
      // ">" for this and every later tag: the remaining markup never becomes
      // visible text, and no later tag rescans to the end (that would be
      // quadratic).
      quoteAware = false
      tagEnd = value.indexOf(">", tagStart + 1)
    }
    if (tagEnd === -1) {
      // An unterminated tag runs to the end of the input and is dropped.
      break
    }
    rawTextTag = readRawTextTag(value, tagStart, tagEnd)
    cursor = tagEnd + 1
  }

  return text.join("")
}

/**
 * Plain-text rendering of an HTML body: tags and comments removed (quoted
 * attribute values may contain ">"), `<style>`/`<script>` contents dropped,
 * common entities decoded once and whitespace collapsed. Every search starts
 * at a forward-moving cursor, so the scan stays linear on hostile input.
 */
export const stripHtml = (html: string): string =>
  scanHtmlText(String(html))
    .replace(/&(?:nbsp|amp|lt|gt|#39|quot);/gi, (entity) => HTML_ENTITIES[entity.toLowerCase()] ?? entity)
    .replace(/\s+/g, " ")
    .trim()

/** Upper bound on a notification's HTML body, in UTF-8 bytes. */
export const POSTAL_MAX_HTML_BYTES = 2_097_152 // 2 MiB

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
      "Postal notification requires content.subject and content.html or content.text"
    )
  }

  if (Buffer.byteLength(html, "utf8") > POSTAL_MAX_HTML_BYTES) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Postal notification HTML exceeds the 2 MiB limit"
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

const RFC5322_SPECIALS = /[()<>[\]:;@\\,."]/

const formatDisplayName = (name: string) =>
  RFC5322_SPECIALS.test(name) ? `"${name.replace(/(["\\])/g, "\\$1")}"` : name

export const resolvePostalSender = (
  identity: PostalSenderIdentity = {},
  fallbackFrom = ""
) => {
  const from = String(identity.from || fallbackFrom || "").trim()
  const fromName = String(identity.from_name || "").trim()
  const replyTo = String(identity.reply_to || "").trim()

  const formattedFrom = fromName ? `${formatDisplayName(fromName)} <${from}>` : from

  return {
    from: formattedFrom,
    reply_to: replyTo || undefined,
  }
}
