import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"

/**
 * The templates table of the settings page, read as source: these are layout
 * decisions a type check does not hold. The measurements behind the numbers
 * are in the comments of `templates-section.tsx`.
 */
const admin = path.resolve(__dirname, "..")
const read = (file: string) => readFileSync(path.join(admin, file), "utf8")

test("the settings page keeps its two columns and its entries", () => {
  const page = read("routes/settings/postal/page.tsx")

  // `postal.settings.side` is a public widget zone: it needs the side section.
  assert.match(page, /preferredLayoutId="core:two-column"/)
  assert.match(page, /\bside:/)

  // The entry ids are permanent: saved layouts are keyed by them.
  const entries = [...page.matchAll(/<LayoutComposer\.Entry id="([^"]+)">/g)]
  assert.deepEqual(
    entries.map((match) => match[1]),
    ["postal:settings-general", "postal:settings-templates", "postal:settings-webhook"]
  )
})

test("the templates table fits the main column of the page", () => {
  const section = read("components/settings/templates-section.tsx")

  const max = Number(/export const TEMPLATE_COLUMN_MAX = (\d+)\b/.exec(section)?.[1])
  assert.match(
    section,
    /columnHelper\.accessor\("template", \{\s*header: [^\n]+\n\s*maxSize: TEMPLATE_COLUMN_MAX,/
  )
  // Both lines of the column are cut where it ends, with the whole text as a tooltip.
  assert.equal(section.match(/<TruncatedText[ >]/g)?.length, 2)

  // Between xl and 2xl the audience, the second column, is not drawn.
  const container = /export const TEMPLATES_CONTAINER_CLASS =\s*"([^"]+)"/.exec(section)?.[1]
  assert.deepEqual(container?.split(" "), [
    "divide-y",
    "p-0",
    "[&_.border-t:has(>div:only-child:empty)]:hidden",
    "xl:max-2xl:[&_tr>:nth-child(2)]:hidden",
  ])
  assert.match(section, /<Container className=\{TEMPLATES_CONTAINER_CLASS\}>/)

  // The rule counts in the row: template, audience, events, row actions, and no other column.
  const order = ["template", "audience", "events"]
    .map((id) => `columnHelper.accessor("${id}"`)
    .concat('id: "actions"')
  const places = order.map((text) => section.indexOf(text))
  assert.ok(!places.includes(-1))
  assert.deepEqual(
    [...places].sort((a, b) => a - b),
    places
  )
  assert.equal(section.match(/columnHelper\.(accessor|display)\(/g)?.length, 4)
  // A column the table adds itself would move the place.
  assert.doesNotMatch(section, /rowSelection|commands=/)

  // Measured: the audience 147px, the events 249px, the row actions 52px. Of the dashboard,
  // measured as well: its sidebar 220px, the padding of a page 24px, and the side column of
  // the two-column layout 440px with a gap of 16px.
  const [audience, events, actions] = [147, 249, 52]
  // One column below xl: the card is 744px at 768px.
  assert.ok(max + audience + events + actions <= 768 - 24)
  // Two columns from xl: the main column is 580px at 1280px, without the audience.
  assert.ok(max + events + actions <= 1280 - 220 - 24 - 440 - 16)
  // And 836px at 1536px, with it.
  assert.ok(max + audience + events + actions <= 1536 - 220 - 24 - 440 - 16)
})

test("the callback path wraps after its last slash and the callback URL where it has to", () => {
  const section = read("components/settings/webhook-section.tsx")
  const url = read("components/activity/endpoint-section.tsx")

  for (const source of [section, url]) {
    assert.doesNotMatch(source, /break-all/)
  }

  // The pattern: two parts that wrap as wholes, so "<token>" is never broken.
  assert.match(section, /WEBHOOK_CALLBACK_PATTERN = \["\/postal\/webhooks\/", "<token>"\] as const/)
  assert.match(section, /<Code className="flex-wrap">\s*\{WEBHOOK_CALLBACK_PATTERN\.map\(/)
  // The URL carries the token and is as long as the origin: it has no place to prefer.
  assert.match(url, /<Code className="\[overflow-wrap:anywhere\]">\{url\}<\/Code>/)
})
