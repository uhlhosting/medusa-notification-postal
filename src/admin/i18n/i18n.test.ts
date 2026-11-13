import test from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { POSTAL_TEMPLATE_NAMES } from "../../lib/postal-template-examples"
import { POSTAL_WEBHOOK_STATUSES } from "../../lib/postal-webhook-activity"
import {
  NOTIFICATION_STATUSES,
  POSTAL_MESSAGE_STATUSES,
} from "../lib/postal-status"
import {
  POSTAL_TEMPLATE_AUDIENCES,
  POSTAL_TEMPLATE_REFERENCE,
} from "../lib/template-reference"

type Bundle = { [key: string]: string | Bundle }

const ADMIN_DIR = join(__dirname, "..")

const flatten = (bundle: Bundle, prefix = ""): Record<string, string> =>
  Object.entries(bundle).reduce<Record<string, string>>((keys, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key

    return typeof value === "string"
      ? { ...keys, [path]: value }
      : { ...keys, ...flatten(value, path) }
  }, {})

const readJson = (path: string): Bundle => JSON.parse(readFileSync(path, "utf8"))

const en = flatten(readJson(join(__dirname, "json", "en.json")))
const de = flatten(readJson(join(__dirname, "json", "de.json")))

// The dashboard's own English bundle: plugin code may reuse its keys
// (`actions.save`, `general.areYouSure`, …) through `fallbackNS`.
const core = flatten(
  readJson(
    join(
      dirname(require.resolve("@medusajs/dashboard/package.json")),
      "src/i18n/translations/en.json"
    )
  )
)

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)

    if (entry.isDirectory()) {
      return sourceFiles(path)
    }

    return /\.tsx?$/.test(path) && !/\.(test|d)\.tsx?$/.test(path) ? [path] : []
  })

const sources = sourceFiles(ADMIN_DIR).map((file) => ({
  file: file.replace(ADMIN_DIR, "src/admin"),
  source: readFileSync(file, "utf8"),
}))

const matches = (pattern: RegExp) =>
  sources.flatMap(({ file, source }) =>
    [...source.matchAll(pattern)].map((match) => ({ key: match[1]!, file }))
  )

test("every static t() key exists in the Postal bundle or in the dashboard's", () => {
  const used = matches(/\bt\(\s*["']([\w.-]+)["']/g)
  assert.ok(used.length > 50, "the key scanner found too few t() calls")

  const missing = used
    .filter(({ key }) => !(key in en) && !(key in core))
    .map(({ key, file }) => `${key} (${file})`)

  assert.deepEqual(missing, [])
})

test("every <Trans> key exists and keeps its component tags in both locales", () => {
  const used = matches(/i18nKey=["']([\w.-]+)["']/g)
  assert.ok(used.length > 0, "expected at least one <Trans> usage")

  const tags = (value: string) => (value.match(/<\/?\d+>/g) ?? []).sort().join(",")

  for (const { key, file } of used) {
    assert.ok(key in en, `${key} (${file}) is missing from en.json`)
    assert.ok(tags(en[key]!).length > 0, `${key} has no component tags`)
    assert.equal(tags(de[key] ?? ""), tags(en[key]!), `${key} tags differ in de.json`)
  }
})

test("keys built from data exist for every value", () => {
  const required = [
    ...POSTAL_TEMPLATE_NAMES.flatMap((name) =>
      ["label", "purpose", "inputs"].map((part) => `templates.items.${name}.${part}`)
    ),
    ...POSTAL_TEMPLATE_AUDIENCES.map((value) => `templates.audience.${value}`),
    ...Object.values(POSTAL_TEMPLATE_REFERENCE).map(
      ({ source }) => `templates.source.${source}`
    ),
    ...NOTIFICATION_STATUSES.map((status) => `deliveries.status.${status}`),
    ...POSTAL_WEBHOOK_STATUSES.map((status) => `events.status.${status}`),
    ...POSTAL_MESSAGE_STATUSES.map((status) => `message.status.${status}`),
  ]

  assert.deepEqual(
    required.filter((key) => !(key in en)),
    []
  )
})

test("route labels are translation keys of the postal namespace", () => {
  const routes = sources.filter(({ file }) => file.includes("/routes/"))
  const labels = routes.flatMap(({ file, source }) =>
    [...source.matchAll(/label:\s*["']([\w.-]+)["']/g)].map((match) => ({
      key: match[1]!,
      file,
      translated: /translationNs:\s*["']postal["']/.test(source),
    }))
  )

  assert.ok(labels.length > 0, "expected route labels")

  for (const { key, file, translated } of labels) {
    assert.ok(translated, `${file} sets a label without translationNs: "postal"`)
    assert.ok(key in en, `${key} (${file}) is missing from en.json`)
  }
})

test("en and de define exactly the same keys", () => {
  assert.deepEqual(
    Object.keys(en).filter((key) => !(key in de)),
    [],
    "keys missing from de.json"
  )
  assert.deepEqual(
    Object.keys(de).filter((key) => !(key in en)),
    [],
    "keys in de.json but not en.json"
  )
})

test("no translation is empty and placeholders match across locales", () => {
  const placeholders = (value: string) =>
    (value.match(/{{\s*\w+\s*}}/g) ?? []).sort().join(",")

  for (const [key, value] of Object.entries(en)) {
    assert.notEqual(value.trim(), "", `${key} is empty in en.json`)
    assert.notEqual(de[key]?.trim(), "", `${key} is empty in de.json`)
    assert.equal(
      placeholders(de[key] ?? ""),
      placeholders(value),
      `${key} uses different {{placeholders}} in de.json`
    )
  }
})

test("German uses umlauts, not transliterations", () => {
  const transliterated =
    /\b\w*(fuer|ueber|Ueber|aender|Aender|moeglich|koenn|muess|waehl|Waehl|pruef|Pruef|gueltig|zurueck|loesch|Schluessel|Empfaenger|verfueg|Verfueg|oeffn|Oeffn|ausgefuehrt|Gruess|groess)\w*\b/

  const offending = Object.entries(de)
    .filter(([, value]) => transliterated.test(value))
    .map(([key, value]) => `${key}: ${value}`)

  assert.deepEqual(offending, [])
})
