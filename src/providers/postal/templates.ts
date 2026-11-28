export type PostalTemplateName =
  | "default"
  | "postal-test"
  | "postal-admin-test"
  | "order-placed"
  | "admin-invite"
  | "password-reset"
  | "email-verification"
  | "welcome"
  | "abandoned-cart"
  | "restock-available"

export type PostalTemplateContent = {
  subject?: string
  html?: string
  text?: string
}

export type PostalSenderIdentity = {
  from?: string
  from_name?: string
  reply_to?: string
}

export type PostalTemplateDefinition = {
  subject: string
  html?: string
  text?: string
}

export type PostalTemplateOption = {
  value: PostalTemplateName
  label: string
  description: string
}

export type PostalTemplatePreview = PostalTemplateOption & {
  subject: string
  html: string
  text: string
}

export type PostalTemplateExample = PostalTemplatePreview & {
  to: string
  from: string
  from_name: string
  reply_to: string
  cc: string[]
  bcc: string[]
  headers: Record<string, string>
  workflow_event: string
  workflow_run_id: string
  custom_args: Record<string, string>
  metadata: Record<string, string>
}

const TEST_TO = "recipient@example.com"

const normalizeWhitespace = (value: string) => value.trim().replace(/\s+/g, " ")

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

export const stripPostalHtml = (value: string) => {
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
      text.push(value.slice(tagStart))
      break
    }
    rawTextTag = readRawTextTag(value, tagStart, tagEnd)
    cursor = tagEnd + 1
  }

  return normalizeWhitespace(
    text
      .join("")
      .replace(/&nbsp;/gi, " ")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&#39;/gi, "'")
      .replace(/&quot;/gi, "\"")
      .replace(/&amp;/gi, "&")
  )
}

const buildRichHtmlTemplate = (
  eyebrow: string,
  title: string,
  body: string,
  footer: string,
  preview?: string
) => `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
  </head>
  <body style="background-color:#f5f1ea;margin:0;padding:0;font-family:'Helvetica Neue',Helvetica,Arial,'Noto Sans','Liberation Sans',sans-serif;color:#171717">
    <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent">
      ${preview || title}
    </div>
    <table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation" align="center">
      <tbody>
        <tr>
          <td style="margin:0;padding:0;background-color:#f5f1ea;font-family:'Helvetica Neue',Helvetica,Arial,'Noto Sans','Liberation Sans',sans-serif;color:#171717">
            <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:100%;padding:24px 12px 36px">
              <tbody>
                <tr>
                  <td>
                    <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="max-width:640px;margin:0 auto;border-radius:28px;overflow:hidden;background-color:#ffffff;border:1px solid #e7dfd3;box-shadow:0 12px 32px rgba(17, 17, 17, 0.08)">
                      <tbody>
                        <tr style="width:100%">
                          <td>
                            <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="height:6px;background-color:#171717">
                              <tbody>
                                <tr>
                                  <td></td>
                                </tr>
                              </tbody>
                            </table>
                            <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="padding:28px 32px 22px;background-color:#fffdf8;border-bottom:1px solid #f0e9df">
                              <tbody>
                                <tr>
                                  <td>
                                    <p style="font-size:12px;line-height:18px;margin:0 0 12px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#7b6b52">
                                      ${eyebrow}
                                    </p>
                                    <h1 style="margin:0;font-size:30px;line-height:36px;font-weight:800;letter-spacing:-0.02em;color:#111111">
                                      ${title}
                                    </h1>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                            <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="padding:28px 32px 16px;background-color:#ffffff">
                              <tbody>
                                <tr>
                                  <td>
                                    <div style="font-size:16px;line-height:28px;color:#222222">
                                      ${body}
                                    </div>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                            <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="padding:0 32px 32px;background-color:#ffffff">
                              <tbody>
                                <tr>
                                  <td>
                                    <div style="margin-top:12px;padding:18px 20px;background-color:#fff8ef;border:1px solid #f1e1cf;border-radius:20px;color:#6b5b45;font-size:14px;line-height:22px">
                                      ${footer}
                                    </div>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  </body>
</html>`

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

const buildModernFallbackHtml = (subject: string, text: string) => {
  const cleanSubject = subject.trim() || "Notification"
  const cleanText = text.trim() || "This is a transactional email."
  const safeSubject = escapeHtml(cleanSubject)
  const safeText = escapeHtml(cleanText).replaceAll("\n", "<br>")
  return buildRichHtmlTemplate(
    "Postal Notification",
    safeSubject,
    `<p style="margin:0">${safeText}</p>`,
    "This is an automatically generated HTML fallback so the message still renders well in clients that prefer rich formatting.",
    safeSubject
  )
}

const normalizeTemplateHtml = (value: string, fallback: string, subject: string) => {
  const normalized = value.trim()
  return normalized || buildModernFallbackHtml(subject, fallback)
}

export const POSTAL_TEMPLATE_REGISTRY: Record<
  PostalTemplateName,
  PostalTemplateDefinition
> = {
  default: {
    subject: "Notification",
    html: buildRichHtmlTemplate(
      "Postal Notification",
      "Notification",
      `
        <p style="margin:0 0 14px">
          This is a generic Postal notification preview used for template validation.
        </p>
        <div style="margin:22px 0 8px;padding:18px 20px;border:1px solid #efe3d4;border-radius:20px;background:#fffaf2">
          <p style="margin:0;font-weight:700;color:#111111">Fallback preview</p>
          <p style="margin:8px 0 0;color:#4b453e">
            Use this template when a workflow does not provide a more specific subject or body.
          </p>
        </div>
      `,
      "Use this template as a fallback when a workflow does not provide a more specific subject or body.",
      "Postal notification preview"
    ),
    text: "This is a generic Postal notification preview used for template validation.",
  },
  "postal-test": {
    subject: "Postal test send",
    html: buildRichHtmlTemplate(
      "Postal Transport Check",
      "Postal Test Send",
      `
        <p style="margin:0 0 16px">
          This is a Postal test message from Medusa.
        </p>
        <div style="margin:22px 0 8px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
          <div style="padding:16px 18px;border:1px solid #efe3d4;border-radius:18px;background:#fffaf2">
            <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#7b6b52;font-weight:700">Transport</p>
            <p style="margin:0;font-size:16px;line-height:24px;font-weight:700;color:#111111">Postal API and workflow delivery</p>
          </div>
          <div style="padding:16px 18px;border:1px solid #efe3d4;border-radius:18px;background:#fffaf2">
            <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#7b6b52;font-weight:700">Result</p>
            <p style="margin:0;font-size:16px;line-height:24px;font-weight:700;color:#111111">Rich HTML preview renders correctly</p>
          </div>
        </div>
      `,
      "If you received this message, the Postal transport and workflow path are both working.",
      "Postal transport and workflow path are working."
    ),
    text: "Postal test message from Medusa.",
  },
  "postal-admin-test": {
    subject: "Postal test from Medusa Admin",
    html: buildRichHtmlTemplate(
      "Medusa Admin Settings",
      "Postal Test From Admin",
      `
        <p style="margin:0 0 16px">
          Postal provider test message from Medusa Admin settings.
        </p>
        <div style="margin:22px 0 8px;padding:18px 20px;border-radius:20px;background:#f4f8ff;border:1px solid #dbe7ff">
          <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#35507a;font-weight:700">Admin check</p>
          <p style="margin:0;font-size:16px;line-height:24px;color:#111111">
            This message confirms the saved Postal configuration can send through the live provider.
          </p>
        </div>
      `,
      "This message confirms the saved Postal configuration can send through the live provider.",
      "Postal admin configuration test."
    ),
    text: "Postal provider test message from Medusa Admin settings.",
  },
  "order-placed": {
    subject: "Order confirmation",
    html: buildRichHtmlTemplate(
      "Order Receipt",
      "Thanks for your order",
      `
        <p style="margin:0 0 18px">
          We have received your order and are preparing it for fulfillment.
        </p>
        <div style="margin:0 0 18px;padding:18px 20px;border-radius:20px;background:#fffaf2;border:1px solid #efe3d4">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:collapse">
            <tbody>
              <tr>
                <td style="padding:0 0 12px;color:#7b6b52;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">Order summary</td>
              </tr>
              <tr>
                <td style="padding:0 0 8px;font-size:16px;line-height:24px;font-weight:700;color:#111111">Order received</td>
              </tr>
              <tr>
                <td style="padding:0;font-size:15px;line-height:24px;color:#4b453e">We will email you again once your items move into fulfillment.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style="margin:0">
          <a href="https://example.com/account/orders" style="display:inline-block;background-color:#171717;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 22px;font-size:15px;font-weight:700;line-height:20px">View order details</a>
        </p>
      `,
      "This is a sample customer-facing transactional message.",
      "Your order has been received and is being prepared."
    ),
    text: "We have received your order and are preparing it for fulfillment.",
  },
  "admin-invite": {
    subject: "You have been invited to Medusa Admin",
    html: buildRichHtmlTemplate(
      "Medusa Admin",
      "Accept your Admin invitation",
      `
        <p style="margin:0 0 14px">
          You have been invited to administer this Medusa environment.
        </p>
        <div style="margin:0 0 20px;padding:18px 20px;border-radius:20px;background:#f4f8ff;border:1px solid #dbe7ff">
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#35507a;font-weight:700">Secure access</p>
          <p style="margin:0;font-size:15px;line-height:24px;color:#2b3d57">
            The invitation link can only be used once and expires automatically.
          </p>
        </div>
        <p style="margin:0">
          <a href="https://example.com/app/invite?token=example" style="display:inline-block;background-color:#171717;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 22px;font-size:15px;font-weight:700;line-height:20px">Accept invitation</a>
        </p>
      `,
      "If you were not expecting this invitation, you can safely ignore this message.",
      "You have been invited to Medusa Admin."
    ),
    text: "You have been invited to administer this Medusa environment.",
  },
  "password-reset": {
    subject: "Reset your password",
    html: buildRichHtmlTemplate(
      "Account Security",
      "Reset your password",
      `
        <p style="margin:0 0 14px">
          We received a request to reset the password for your account.
        </p>
        <div style="margin:0 0 20px;padding:18px 20px;border-radius:20px;background:#fff7f8;border:1px solid #f3d7dd">
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#8e4b5a;font-weight:700">Security notice</p>
          <p style="margin:0 0 8px;font-size:15px;line-height:24px;color:#4b453e">This link can only be used once and will expire for security reasons.</p>
          <p style="margin:0;font-size:15px;line-height:24px;color:#4b453e">If you did not request this, you can ignore this email and your password will remain unchanged.</p>
        </div>
        <p style="margin:0">
          <a href="https://example.com/reset-password" style="display:inline-block;background-color:#171717;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 22px;font-size:15px;font-weight:700;line-height:20px">Reset password</a>
        </p>
      `,
      "If you did not request this reset, you can safely ignore this message.",
      "We received a request to reset the password for your account."
    ),
    text: "We received a request to reset the password for your account.",
  },
  "email-verification": {
    subject: "Verify your email address",
    html: buildRichHtmlTemplate(
      "Account Security",
      "Verify your email address",
      `
        <p style="margin:0 0 14px">
          Use the verification link in this email to confirm your email address and finish setting up your account.
        </p>
        <div style="margin:0 0 20px;padding:18px 20px;border-radius:20px;background:#f4f8ff;border:1px solid #dbe7ff">
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#35507a;font-weight:700">Verification notice</p>
          <p style="margin:0 0 8px;font-size:15px;line-height:24px;color:#2b3d57">This link is for account activation and should only be used by the intended recipient.</p>
          <p style="margin:0;font-size:15px;line-height:24px;color:#2b3d57">If you did not request this message, you can safely ignore it.</p>
        </div>
        <p style="margin:0">
          <a href="https://example.com/verify-email" style="display:inline-block;background-color:#171717;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 22px;font-size:15px;font-weight:700;line-height:20px">Verify email</a>
        </p>
      `,
      "If you did not request this message, you can safely ignore it.",
      "Verify your email address"
    ),
    text: "Use the link in this email to verify your email address.",
  },
  welcome: {
    subject: "Welcome",
    html: buildRichHtmlTemplate(
      "Customer Welcome",
      "Welcome aboard",
      `
        <p style="margin:0 0 18px">
          We are glad to have you with us.
        </p>
        <div style="margin:0 0 18px;padding:18px 20px;border-radius:20px;background:#f6fbf5;border:1px solid #dcebd8">
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#57705b;font-weight:700">Next steps</p>
          <ul style="margin:0;padding:0 0 0 18px;color:#334033">
            <li style="margin:0 0 8px">Explore the storefront</li>
            <li style="margin:0 0 8px">Review your account details</li>
            <li style="margin:0">Reach out if you need help</li>
          </ul>
        </div>
        <p style="margin:0">
          <a href="https://example.com" style="display:inline-block;background-color:#171717;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 22px;font-size:15px;font-weight:700;line-height:20px">Explore storefront</a>
        </p>
      `,
      "Use this template for onboarding and first-contact customer messaging.",
      "We are glad to have you with us."
    ),
    text: "We are glad to have you with us.",
  },
  "abandoned-cart": {
    subject: "You left items in your cart",
    html: buildRichHtmlTemplate(
      "Cart Recovery",
      "You left items in your cart",
      `
        <p style="margin:0 0 14px">
          We saved the items you added to your cart. You can return any time and finish checkout in a couple of clicks.
        </p>
        <div style="margin:0 0 18px;padding:18px 20px;border-radius:20px;background:#fffaf2;border:1px solid #efe3d4">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:collapse">
            <tbody>
              <tr>
                <td style="padding:0 0 12px;color:#7b6b52;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase">Items waiting for you</td>
              </tr>
              <tr>
                <td style="padding:0 0 8px;font-size:16px;line-height:24px;font-weight:700;color:#111111">Cart summary</td>
              </tr>
              <tr>
                <td style="padding:0;font-size:15px;line-height:24px;color:#4b453e">Keep the recovery message focused on the products, the total, and a single clear return path.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style="margin:0">
          <a href="https://example.com/cart" style="display:inline-block;background-color:#171717;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 22px;font-size:15px;font-weight:700;line-height:20px">Return to cart</a>
        </p>
      `,
      "If you already completed your order, you can ignore this message.",
      "We saved the items you added to your cart."
    ),
    text: "We saved the items you added to your cart.",
  },
  "restock-available": {
    subject: "Product is back in stock",
    html: buildRichHtmlTemplate(
      "Back In Stock",
      "Product is back in stock",
      `
        <p style="margin:0 0 14px">
          The item you asked us to watch is available again. If you still want it, you can go straight to the product page and place your order.
        </p>
        <div style="margin:0 0 18px;padding:18px 20px;border-radius:20px;background:#f4f8ff;border:1px solid #dbe7ff">
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#35507a;font-weight:700">Product</p>
          <p style="margin:0;font-size:15px;line-height:24px;color:#2b3d57">
            Use this message when inventory changes should trigger a customer notification.
          </p>
        </div>
        <p style="margin:0">
          <a href="https://example.com/products/example-product" style="display:inline-block;background-color:#171717;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 22px;font-size:15px;font-weight:700;line-height:20px">View product</a>
        </p>
      `,
      "If you no longer need this item, you can ignore this email.",
      "The item you asked us to watch is available again."
    ),
    text: "The item you asked us to watch is available again.",
  },
}

const POSTAL_TEMPLATE_ORDER: PostalTemplateName[] = [
  "postal-admin-test",
  "postal-test",
  "order-placed",
  "admin-invite",
  "password-reset",
  "email-verification",
  "welcome",
  "abandoned-cart",
  "restock-available",
]

export const normalizeTemplateName = (
  template?: string
): PostalTemplateName | null => {
  if (!template) {
    return null
  }

  const normalized = template.trim().toLowerCase()
  // Own keys only: `in` also matches inherited names such as "constructor"
  // or "__proto__", which are not templates.
  if (Object.prototype.hasOwnProperty.call(POSTAL_TEMPLATE_REGISTRY, normalized)) {
    return normalized as PostalTemplateName
  }

  return null
}

export const resolvePostalTemplate = (
  template?: string,
  content: PostalTemplateContent = {}
) => {
  const templateName = normalizeTemplateName(template)
  const templateLabel = template?.trim() || templateName || "default"
  const defaults = templateName
    ? POSTAL_TEMPLATE_REGISTRY[templateName]
    : POSTAL_TEMPLATE_REGISTRY.default
  const subject = content.subject?.trim() || defaults.subject
  const contentHtml = content.html?.trim() || ""
  const contentText = content.text?.trim() || ""
  const text = contentText
    ? contentText
    : contentHtml
      ? stripPostalHtml(contentHtml)
      : defaults.text || stripPostalHtml(defaults.html || "")
  const html = normalizeTemplateHtml(
    contentHtml,
    text || defaults.text || "",
    subject
  )

  return {
    template_name: templateLabel,
    subject,
    html,
    text,
  }
}

// Derived from static data, so it is built once rather than on every call —
// the admin settings page reads it on each render.
const POSTAL_TEMPLATE_OPTIONS: PostalTemplateOption[] =
  POSTAL_TEMPLATE_ORDER.map((value) => {
    const definition = POSTAL_TEMPLATE_REGISTRY[value]
    const label = value
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")

    return {
      value,
      label,
      description: definition.subject,
    }
  })

export const getPostalTemplateOptions = (): PostalTemplateOption[] =>
  POSTAL_TEMPLATE_OPTIONS

export const getPostalTemplatePreview = (
  template: PostalTemplateName
): PostalTemplatePreview => {
  const definition = POSTAL_TEMPLATE_REGISTRY[template]
  const option = POSTAL_TEMPLATE_OPTIONS.find(
    (candidate) => candidate.value === template
  )

  return {
    value: template,
    label: option?.label || template,
    description: option?.description || definition.subject,
    subject: definition.subject,
    html: definition.html || "",
    text: definition.text || "",
  }
}

// Static example payloads — hoisted so the whole record is not re-allocated on
// every call (the admin page reads one entry per render).
const POSTAL_TEMPLATE_EXAMPLES: Record<
  PostalTemplateName,
  Omit<PostalTemplateExample, keyof PostalTemplatePreview>
> = {
    default: {
      to: TEST_TO,
      from: "no-reply@example.com",
      from_name: "Example Store",
      reply_to: "support@example.com",
      cc: [],
      bcc: [],
      headers: {
        "X-Trace-Id": "trace_default",
      },
      workflow_event: "postal.example.default",
      workflow_run_id: "wf_example_default",
      custom_args: {
        example: "default",
      },
      metadata: {
        audience: "customer",
      },
    },
    "postal-test": {
      to: TEST_TO,
      from: "no-reply@example.com",
      from_name: "Example Store",
      reply_to: "support@example.com",
      cc: [],
      bcc: [],
      headers: {
        "X-Trace-Id": "trace_postal_test",
      },
      workflow_event: "postal.example.test",
      workflow_run_id: "wf_example_postal_test",
      custom_args: {
        example: "postal-test",
      },
      metadata: {
        audience: "operator",
      },
    },
    "postal-admin-test": {
      to: TEST_TO,
      from: "no-reply@example.com",
      from_name: "Example Store",
      reply_to: "support@example.com",
      cc: [],
      bcc: [],
      headers: {
        "X-Trace-Id": "trace_admin_test",
      },
      workflow_event: "postal.example.admin_test",
      workflow_run_id: "wf_example_admin_test",
      custom_args: {
        example: "postal-admin-test",
      },
      metadata: {
        audience: "operator",
      },
    },
    "order-placed": {
      to: TEST_TO,
      from: "orders@example.com",
      from_name: "Example Store",
      reply_to: "orders@example.com",
      cc: [],
      bcc: [],
      headers: {
        "X-Order-Id": "ord_123",
      },
      workflow_event: "order.placed",
      workflow_run_id: "wf_example_order_placed",
      custom_args: {
        order_id: "ord_123",
      },
      metadata: {
        store: "main",
      },
    },
    "admin-invite": {
      to: TEST_TO,
      from: "security@example.com",
      from_name: "Example Store",
      reply_to: "support@example.com",
      cc: [],
      bcc: [],
      headers: {
        "X-Invite-Flow": "admin-invite",
      },
      workflow_event: "invite.created",
      workflow_run_id: "wf_example_admin_invite",
      custom_args: {
        invite_id: "invite_123",
      },
      metadata: {
        audience: "admin",
      },
    },
    "password-reset": {
      to: TEST_TO,
      from: "security@example.com",
      from_name: "Example Store",
      reply_to: "support@example.com",
      cc: [],
      bcc: [],
      headers: {
        "X-Reset-Flow": "password-reset",
      },
      workflow_event: "customer.password_reset",
      workflow_run_id: "wf_example_password_reset",
      custom_args: {
        reset_token: "token_123",
      },
      metadata: {
        store: "main",
      },
    },
    "email-verification": {
      to: TEST_TO,
      from: "security@example.com",
      from_name: "Example Store",
      reply_to: "support@example.com",
      cc: [],
      bcc: [],
      headers: {
        "X-Verification-Flow": "email-verification",
      },
      workflow_event: "customer.email_verification",
      workflow_run_id: "wf_example_email_verification",
      custom_args: {
        verification_token: "token_456",
      },
      metadata: {
        store: "main",
      },
    },
    welcome: {
      to: TEST_TO,
      from: "hello@example.com",
      from_name: "Example Store",
      reply_to: "support@example.com",
      cc: [],
      bcc: [],
      headers: {
        "X-Welcome-Campaign": "default",
      },
      workflow_event: "customer.welcome",
      workflow_run_id: "wf_example_welcome",
      custom_args: {
        segment: "new-customer",
      },
      metadata: {
        store: "main",
      },
    },
    "abandoned-cart": {
      to: TEST_TO,
      from: "orders@example.com",
      from_name: "Example Store",
      reply_to: "orders@example.com",
      cc: [],
      bcc: [],
      headers: {},
      workflow_event: "cart.abandoned",
      workflow_run_id: "wf_example_abandoned_cart",
      custom_args: {
        cart_id: "cart_123",
      },
      metadata: {
        store: "main",
      },
    },
    "restock-available": {
      to: TEST_TO,
      from: "hello@example.com",
      from_name: "Example Store",
      reply_to: "support@example.com",
      cc: [],
      bcc: [],
      headers: {},
      workflow_event: "restock.available",
      workflow_run_id: "wf_example_restock_available",
      custom_args: {
        product_id: "prod_123",
      },
      metadata: {
        store: "main",
      },
    },
}

export const getPostalTemplateExample = (
  template: PostalTemplateName
): PostalTemplateExample => ({
  ...getPostalTemplatePreview(template),
  ...POSTAL_TEMPLATE_EXAMPLES[template],
})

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
