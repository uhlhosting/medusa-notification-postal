import test from "node:test"
import assert from "node:assert/strict"
import {
  getPostalTemplateExample,
  normalizePostalCustomArgs,
  getPostalTemplateOptions,
  getPostalTemplatePreview,
  resolvePostalTemplate,
  resolvePostalSender,
} from "./templates"

test("resolvePostalTemplate applies registry defaults", () => {
  const resolved = resolvePostalTemplate("postal-admin-test")

  assert.equal(resolved.template_name, "postal-admin-test")
  assert.equal(resolved.subject, "Postal test from Medusa Admin")
  assert.match(resolved.html, /Medusa Admin settings/)
  assert.equal(resolved.text, "Postal provider test message from Medusa Admin settings.")
})

test("resolvePostalTemplate provides rich html for built-in text templates", () => {
  const defaultTemplate = resolvePostalTemplate("default")
  const postalTestTemplate = resolvePostalTemplate("postal-test")

  assert.match(defaultTemplate.html, /Postal Notification/)
  assert.match(defaultTemplate.html, /generic Postal notification preview/)
  assert.match(postalTestTemplate.html, /Postal test send/)
  assert.match(postalTestTemplate.html, /Postal test message from Medusa/)
})

test("resolvePostalTemplate preserves custom template names", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    subject: "Custom subject",
  })

  assert.equal(resolved.template_name, "custom-template")
  assert.equal(resolved.subject, "Custom subject")
  assert.match(resolved.html, /Notification/)
  assert.match(resolved.text, /generic Postal notification preview/)
})

test("resolvePostalTemplate falls back to default subject and rich html", () => {
  const resolved = resolvePostalTemplate("  ")

  assert.equal(resolved.template_name, "default")
  assert.equal(resolved.subject, "Notification")
  assert.match(resolved.html, /Postal Notification/)
  assert.match(resolved.text, /generic Postal notification preview/)
})

test("resolvePostalTemplate handles an undefined template name", () => {
  const resolved = resolvePostalTemplate(undefined, {
    text: "Direct plain body",
  })

  assert.equal(resolved.template_name, "default")
  assert.equal(resolved.subject, "Notification")
  assert.equal(resolved.text, "Direct plain body")
  assert.match(resolved.html, /Direct plain body/)
})

test("resolvePostalTemplate strips html and rehydrates missing body text", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    subject: "Custom subject",
    html: "<p>Hello <strong>world</strong> &amp; team</p>",
  })

  assert.equal(resolved.text, "Hello world & team")
  assert.equal(resolved.subject, "Custom subject")
})

test("resolvePostalTemplate derives text from html when text is missing", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    subject: "Custom subject",
    html: "<p>Hello <strong>world</strong></p>",
  })

  assert.equal(resolved.subject, "Custom subject")
  assert.equal(resolved.html, "<p>Hello <strong>world</strong></p>")
  assert.equal(resolved.text, "Hello world")
})

test("resolvePostalTemplate omits style and script bodies from derived text", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    html: "<style>body { color: red }</style><p>Hello &amp; team</p><script>alert(1)</script>",
  })

  assert.equal(resolved.text, "Hello & team")
})

test("resolvePostalTemplate ignores html comments containing markup examples", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    html: "<p>Hello</p><!-- 2 > 1 and <style> is only an example --><p>world</p>",
  })

  assert.equal(resolved.text, "Hello world")
})

test("resolvePostalTemplate ignores comment markers inside quoted attributes", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    html: "<div data-note=\"><!--\">visible</div>",
  })

  assert.equal(resolved.text, "visible")
})

test("resolvePostalTemplate treats quotes in unquoted urls as attribute text", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    html: "<a href=/search?filter='>Sale</a>",
  })

  assert.equal(resolved.text, "Sale")
})

test("resolvePostalTemplate keeps greater-than signs inside quoted attributes", () => {
  for (const html of [
    "<p title=\"2 > 1\">Hello</p>",
    "<p title='2 > 1'>Hello</p>",
    "<img src=\"a>b\"/>Hello",
    "<img/src=\"a>b\">Hello",
    "<p a/b=\"x>y\">Hello</p>",
  ]) {
    assert.equal(resolvePostalTemplate("custom-template", { html }).text, "Hello")
  }
})

test("resolvePostalTemplate closes html comments like the HTML tokenizer", () => {
  for (const [html, text] of [
    ["<!-->visible--><p>after</p>", "visible--> after"],
    ["<!--->visible--><p>after</p>", "visible--> after"],
    ["<p>Hello</p><!-- note --!><p>world</p>", "Hello world"],
    ["<p>Hello</p><!-- never closed <p>hidden</p>", "Hello"],
    ["<!--!> hidden -->visible", "visible"],
    ["<!----!>visible", "visible"],
  ]) {
    assert.equal(resolvePostalTemplate("custom-template", { html }).text, text)
  }
})

test("resolvePostalTemplate never exposes markup after an unbalanced quote", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    html: "<a href=\"https://example.com>Click</a><p>more</p>",
  })

  assert.equal(resolved.text, "Click more")
})

test("resolvePostalTemplate rescans an unbalanced quote only once", () => {
  // Every tag here hides its first ">" in a closed quote and runs into the
  // final open quote. Rescanning each one to the end would be quadratic.
  const html = "<a b='>'".repeat(20_000) + " c=\""
  const startedAt = Date.now()
  resolvePostalTemplate("custom-template", { html })
  assert.ok(Date.now() - startedAt < 2_000)
})

test("resolvePostalTemplate preserves unterminated tag prefixes as visible text", () => {
  for (const html of [
    "<".repeat(256),
    "<style".repeat(256),
    "<script".repeat(256),
  ]) {
    const resolved = resolvePostalTemplate("custom-template", { html })
    assert.equal(resolved.text, html)
  }
})

test("resolvePostalTemplate preserves explicit text beside malformed html", () => {
  const html = "<style".repeat(256)
  const resolved = resolvePostalTemplate("custom-template", {
    html,
    text: "Explicit plain body",
  })

  assert.equal(resolved.html, html)
  assert.equal(resolved.text, "Explicit plain body")
})

test("resolvePostalTemplate does not parse html when explicit text is present", () => {
  const htmlProbe = {
    trim() {
      return this
    },
    get length() {
      throw new Error("HTML fallback must not be parsed")
    },
  } as unknown as string

  const resolved = resolvePostalTemplate("custom-template", {
    html: htmlProbe,
    text: "Explicit plain body",
  })

  assert.equal(resolved.html, htmlProbe)
  assert.equal(resolved.text, "Explicit plain body")
})

test("resolvePostalTemplate derives html from text when html is missing", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    subject: "Custom subject",
    text: "Plain text body",
  })

  assert.equal(resolved.subject, "Custom subject")
  assert.equal(resolved.text, "Plain text body")
  assert.match(resolved.html, /Custom subject/)
  assert.match(resolved.html, /Plain text body/)
})

test("normalizePostalCustomArgs converts safe keys to headers", () => {
  const headers = normalizePostalCustomArgs({
    "order id": 123,
    customer_group: "vip",
    ignored: null,
    "": "skip-me",
    nested: { nope: true },
  })

  assert.equal(headers["X-Postal-Custom-Arg-order-id"], "123")
  assert.equal(headers["X-Postal-Custom-Arg-customer-group"], "vip")
  assert.equal(Object.keys(headers).length, 2)
})

test("resolvePostalSender formats sender identity", () => {
  const resolved = resolvePostalSender(
    {
      from_name: "Postal Admin",
      reply_to: "reply@example.com",
    },
    "no-reply@example.com"
  )

  assert.equal(resolved.from, "Postal Admin <no-reply@example.com>")
  assert.equal(resolved.reply_to, "reply@example.com")
})

test("resolvePostalSender uses fallback from and omits empty reply-to", () => {
  const resolved = resolvePostalSender({}, "fallback@example.com")

  assert.equal(resolved.from, "fallback@example.com")
  assert.equal(resolved.reply_to, undefined)
})

test("getPostalTemplateOptions returns the built-in examples in order", () => {
  const options = getPostalTemplateOptions()

  assert.equal(options[0]?.value, "postal-admin-test")
  assert.equal(options[0]?.description, "Postal test from Medusa Admin")
  assert.equal(options.some((option) => option.value === "password-reset"), true)
  assert.equal(options.some((option) => option.value === "admin-invite"), true)
  assert.equal(options.some((option) => option.value === "email-verification"), true)
  assert.equal(options.some((option) => option.value === "abandoned-cart"), true)
  assert.equal(options.some((option) => option.value === "restock-available"), true)
})

test("getPostalTemplatePreview returns the template content", () => {
  const preview = getPostalTemplatePreview("order-placed")

  assert.equal(preview.value, "order-placed")
  assert.equal(preview.subject, "Order confirmation")
  assert.match(preview.html, /Thanks for your order/)
  assert.match(preview.text, /We have received your order/)
})

test("getPostalTemplateExample returns example payload data", () => {
  const example = getPostalTemplateExample("order-placed")

  assert.equal(example.to, "recipient@example.com")
  assert.equal(example.from, "orders@example.com")
  assert.deepEqual(example.cc, [])
  assert.deepEqual(example.bcc, [])
  assert.equal(example.headers["X-Order-Id"], "ord_123")
  assert.equal(example.workflow_event, "order.placed")
  assert.equal(example.custom_args.order_id, "ord_123")
  assert.equal(example.metadata.store, "main")
})

test("getPostalTemplatePreview returns the template content for new templates", () => {
  const cartPreview = getPostalTemplatePreview("abandoned-cart")
  assert.equal(cartPreview.value, "abandoned-cart")
  assert.equal(cartPreview.subject, "You left items in your cart")
  assert.match(cartPreview.html, /We saved the items you added to your cart/)

  const restockPreview = getPostalTemplatePreview("restock-available")
  assert.equal(restockPreview.value, "restock-available")
  assert.equal(restockPreview.subject, "Product is back in stock")
  assert.match(restockPreview.html, /available again/)
})

test("getPostalTemplatePreview returns the password reset content", () => {
  const preview = getPostalTemplatePreview("password-reset")

  assert.equal(preview.value, "password-reset")
  assert.equal(preview.subject, "Reset your password")
  assert.match(preview.html, /We received a request to reset the password/)
  assert.match(preview.text, /We received a request to reset the password/)
})

test("getPostalTemplatePreview returns the Admin invitation content", () => {
  const preview = getPostalTemplatePreview("admin-invite")

  assert.equal(preview.value, "admin-invite")
  assert.equal(preview.subject, "You have been invited to Medusa Admin")
  assert.match(preview.html, /Accept your Admin invitation/)
  assert.match(preview.text, /invited to administer this Medusa environment/)
})

test("getPostalTemplateExample returns a redaction-safe Admin invitation example", () => {
  const example = getPostalTemplateExample("admin-invite")

  assert.equal(example.workflow_event, "invite.created")
  assert.equal(example.custom_args.invite_id, "invite_123")
  assert.equal(example.metadata.audience, "admin")
  assert.equal("invite_token" in example.custom_args, false)
})

test("getPostalTemplatePreview returns the email verification content", () => {
  const preview = getPostalTemplatePreview("email-verification")

  assert.equal(preview.value, "email-verification")
  assert.equal(preview.subject, "Verify your email address")
  assert.match(preview.html, /Verify your email address/)
  assert.match(preview.text, /verify your email address/)
})

test("getPostalTemplateExample returns the email verification example payload", () => {
  const example = getPostalTemplateExample("email-verification")

  assert.equal(example.to, "recipient@example.com")
  assert.equal(example.from, "security@example.com")
  assert.equal(example.reply_to, "support@example.com")
  assert.equal(example.headers["X-Verification-Flow"], "email-verification")
  assert.equal(example.custom_args.verification_token, "token_456")
  assert.equal(example.metadata.store, "main")
})

test("getPostalTemplatePreview keeps registry metadata for recovery templates", () => {
  const preview = getPostalTemplatePreview("abandoned-cart")

  assert.equal(preview.label, "Abandoned Cart")
  assert.equal(preview.description, "You left items in your cart")
  assert.match(preview.html, /Cart Recovery/)
})

test("getPostalTemplateExample carries workflow metadata and headers", () => {
  const example = getPostalTemplateExample("restock-available")

  assert.equal(example.workflow_event, "restock.available")
  assert.equal(example.workflow_run_id, "wf_example_restock_available")
  assert.equal(example.headers["X-Trace-Id"], undefined)
  assert.deepEqual(example.cc, [])
  assert.deepEqual(example.bcc, [])
  assert.equal(example.metadata.store, "main")
})

test("getPostalTemplateExample covers all built-in templates", () => {
  const templateNames = [
    "default",
    "postal-test",
    "postal-admin-test",
    "order-placed",
    "admin-invite",
    "password-reset",
    "email-verification",
    "welcome",
    "abandoned-cart",
    "restock-available",
  ] as const

  for (const template of templateNames) {
    const example = getPostalTemplateExample(template)
    assert.equal(example.value, template)
    assert.equal(typeof example.workflow_event, "string")
    assert.equal(typeof example.workflow_run_id, "string")
    assert.equal(typeof example.to, "string")
    assert.equal(typeof example.from, "string")
    assert.equal(typeof example.from_name, "string")
    assert.equal(typeof example.reply_to, "string")
  }
})

test("resolvePostalSender quotes a display name that contains RFC 5322 specials", () => {
  const from = "no-reply@example.com"
  assert.equal(resolvePostalSender({ from, from_name: "Example Store, Inc." }).from, '"Example Store, Inc." <no-reply@example.com>')
  assert.equal(resolvePostalSender({ from, from_name: "Shop: Sales" }).from, '"Shop: Sales" <no-reply@example.com>')
  assert.equal(resolvePostalSender({ from, from_name: 'A "q" \\ b' }).from, '"A \\"q\\" \\\\ b" <no-reply@example.com>')
  assert.equal(resolvePostalSender({ from, from_name: "Postal Admin" }).from, "Postal Admin <no-reply@example.com>")
  assert.equal(resolvePostalSender({ from, from_name: "M\u00fcller Shop" }).from, "M\u00fcller Shop <no-reply@example.com>")
})

test("resolvePostalTemplate treats inherited object keys as unknown templates", () => {
  for (const name of ["constructor", "__proto__", "toString"]) {
    assert.equal(resolvePostalTemplate(name).subject, "Notification", name)
  }
})

test("resolvePostalTemplate decodes double-encoded entities only once", () => {
  // &amp; is decoded last, so "&amp;lt;" stays the literal text "&lt;".
  assert.equal(
    resolvePostalTemplate("custom-template", {
      subject: "S",
      html: "<p>&amp;lt;b&amp;gt; &amp;amp;</p>",
    }).text,
    "&lt;b&gt; &amp;"
  )
  assert.equal(
    resolvePostalTemplate("custom-template", {
      subject: "S",
      html: "<p>&amp;quot;q&amp;quot;</p>",
    }).text,
    "&quot;q&quot;"
  )
})
