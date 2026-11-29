import test from "node:test"
import assert from "node:assert/strict"
import { MedusaError } from "@medusajs/framework/utils"
import {
  normalizePostalCustomArgs,
  resolvePostalTemplate,
  resolvePostalSender,
  stripHtml,
} from "./templates"

const rejectsIncompleteContent = (error: unknown) =>
  error instanceof MedusaError &&
  error.type === MedusaError.Types.INVALID_DATA &&
  /requires content\.subject and content\.html or content\.text/.test(error.message)

test("resolvePostalTemplate never substitutes example content for a missing body", () => {
  // A known template name with no content used to send its demo stub, with
  // example.com links, to the real recipient.
  for (const template of ["password-reset", "order-placed", "admin-invite", "default", undefined]) {
    assert.throws(() => resolvePostalTemplate(template, {}), rejectsIncompleteContent)
  }
})

test("resolvePostalTemplate requires a subject", () => {
  assert.throws(
    () => resolvePostalTemplate("order-placed", { html: "<p>Thanks</p>" }),
    rejectsIncompleteContent
  )
  assert.throws(
    () => resolvePostalTemplate("order-placed", { subject: "   ", text: "Thanks" }),
    rejectsIncompleteContent
  )
})

test("resolvePostalTemplate requires an html or text body", () => {
  assert.throws(
    () => resolvePostalTemplate("order-placed", { subject: "Order confirmation", html: " ", text: "" }),
    rejectsIncompleteContent
  )
})

test("resolvePostalTemplate keeps the template name as a label", () => {
  const resolved = resolvePostalTemplate(" custom-template ", {
    subject: "Custom subject",
    text: "Body",
  })

  assert.equal(resolved.template_name, "custom-template")
})

test("resolvePostalTemplate labels an untemplated notification as default", () => {
  for (const template of [undefined, null, "  "]) {
    const resolved = resolvePostalTemplate(template, {
      subject: "Subject",
      text: "Direct plain body",
    })

    assert.equal(resolved.template_name, "default")
    assert.equal(resolved.subject, "Subject")
    assert.equal(resolved.text, "Direct plain body")
  }
})

test("resolvePostalTemplate derives text from html when text is missing", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    subject: "Custom subject",
    html: "<p>Hello <strong>world</strong> &amp; team</p>",
  })

  assert.equal(resolved.subject, "Custom subject")
  assert.equal(resolved.html, "<p>Hello <strong>world</strong> &amp; team</p>")
  assert.equal(resolved.text, "Hello world & team")
})

test("resolvePostalTemplate wraps text-only content in minimal escaped html", () => {
  const resolved = resolvePostalTemplate("custom-template", {
    subject: "Status <update>",
    text: "First line\nsecond line\n\n<b>not bold</b> & done",
  })

  assert.equal(resolved.text, "First line\nsecond line\n\n<b>not bold</b> & done")
  assert.match(resolved.html, /<title>Status &lt;update&gt;<\/title>/)
  assert.match(resolved.html, /<p>First line<br>second line<\/p>/)
  assert.match(resolved.html, /<p>&lt;b&gt;not bold&lt;\/b&gt; &amp; done<\/p>/)
  // No branding or boilerplate of its own.
  assert.doesNotMatch(resolved.html, /Postal Notification|automatically generated/)
})

test("resolvePostalTemplate keeps caller html and text as given", () => {
  const resolved = resolvePostalTemplate("order-placed", {
    subject: "Order confirmation",
    html: "<p>Thanks</p>",
    text: "Thanks, in plain text",
  })

  assert.equal(resolved.html, "<p>Thanks</p>")
  assert.equal(resolved.text, "Thanks, in plain text")
})

test("stripHtml drops tags, style and script content and decodes common entities", () => {
  assert.equal(stripHtml("<p>Hello <strong>world</strong></p>"), "Hello world")
  assert.equal(
    stripHtml("<style>p { color: red }</style><p>Hi&nbsp;&lt;there&gt;</p><SCRIPT>alert(1)</SCRIPT> &quot;ok&quot; &#39;x&#39;"),
    "Hi <there> \"ok\" 'x'"
  )
  assert.equal(stripHtml("<styles>kept</styles>"), "kept")
  assert.equal(stripHtml("text < unterminated"), "text")
})

test("stripHtml ignores html comments, including markup examples and MSO blocks", () => {
  assert.equal(stripHtml("<p>Hello</p><!-- 2 > 1 and <style> is only an example --><p>world</p>"), "Hello world")
  assert.equal(stripHtml("<p>Hello</p><!--[if mso]><p>mso only</p><![endif]--><p>world</p>"), "Hello world")
  assert.equal(stripHtml("<!-- hidden -->"), "")
})

test("stripHtml keeps greater-than signs inside quoted attributes", () => {
  for (const html of [
    "<p title=\"2 > 1\">Hello</p>",
    "<p title='2 > 1'>Hello</p>",
    "<img src=\"a>b\"/>Hello",
    "<img/src=\"a>b\">Hello",
    "<p a/b=\"x>y\">Hello</p>",
    "<div data-note=\"><!--\">Hello</div>",
    "<a href=/search?filter='>Hello</a>",
  ]) {
    assert.equal(stripHtml(html), "Hello", html)
  }
})

test("stripHtml closes html comments like the HTML tokenizer", () => {
  for (const [html, text] of [
    ["<!-->visible--><p>after</p>", "visible--> after"],
    ["<!--->visible--><p>after</p>", "visible--> after"],
    ["<p>Hello</p><!-- note --!><p>world</p>", "Hello world"],
    ["<p>Hello</p><!-- never closed <p>hidden</p>", "Hello"],
    ["<!--!> hidden -->visible", "visible"],
    ["<!----!>visible", "visible"],
  ]) {
    assert.equal(stripHtml(html), text, html)
  }
})

test("stripHtml never exposes markup after an unbalanced quote", () => {
  assert.equal(
    stripHtml("<a href=\"https://example.com>Click</a><p>more</p>"),
    "Click more"
  )
})

test("stripHtml rescans an unbalanced quote only once", () => {
  // Every tag hides its first ">" in a closed quote and runs into the final
  // open quote. Rescanning each one to the end would be quadratic.
  const started = Date.now()
  stripHtml("<a b='>'".repeat(20_000) + " c=\"")
  assert.ok(Date.now() - started < 2000)
})

test("stripHtml decodes double-encoded entities only once", () => {
  assert.equal(stripHtml("<p>&amp;lt;b&amp;gt; &amp;amp;</p>"), "&lt;b&gt; &amp;")
})

test("stripHtml stays linear on '<'-heavy input", () => {
  const started = Date.now()
  stripHtml("<".repeat(200_000) + "a".repeat(10))
  stripHtml("<style".repeat(50_000))
  assert.ok(Date.now() - started < 2000)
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

test("resolvePostalTemplate caps html at 2 MiB measured in UTF-8 bytes", () => {
  assert.throws(
    () => resolvePostalTemplate("t", { subject: "S", html: "é".repeat(1_048_577) }),
    /exceeds the 2 MiB limit/
  )
  assert.equal(
    resolvePostalTemplate("t", { subject: "S", html: "é".repeat(1_048_576) }).subject,
    "S"
  )
})

test("resolvePostalSender quotes a display name that contains RFC 5322 specials", () => {
  const from = "no-reply@example.com"
  assert.equal(resolvePostalSender({ from, from_name: "Example Store, Inc." }).from, '"Example Store, Inc." <no-reply@example.com>')
  assert.equal(resolvePostalSender({ from, from_name: "Shop: Sales" }).from, '"Shop: Sales" <no-reply@example.com>')
  assert.equal(resolvePostalSender({ from, from_name: 'A "q" \\ b' }).from, '"A \\"q\\" \\\\ b" <no-reply@example.com>')
  assert.equal(resolvePostalSender({ from, from_name: "Postal Admin" }).from, "Postal Admin <no-reply@example.com>")
  assert.equal(resolvePostalSender({ from, from_name: "M\u00fcller Shop" }).from, "M\u00fcller Shop <no-reply@example.com>")
})
