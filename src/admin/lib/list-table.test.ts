import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { createElement, type ComponentType, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import {
  DataTable,
  TooltipProvider,
  createDataTableColumnHelper,
  createDataTableFilterHelper,
  useDataTable,
} from "@medusajs/ui"
import { TABLE_CONTAINER_CLASS } from "./list-table"

/**
 * `TABLE_CONTAINER_CLASS` hides the filter bar of `@medusajs/ui` while it is
 * empty, by its markup: the only element of the table with the class
 * `border-t`, holding a single empty `div`. These tests render the installed
 * `@medusajs/ui` the way the dashboard's `DataTable` does
 * (`alwaysShowFilterBar` with filters) and check that markup, so an upgrade
 * that changes it fails here and not on the page.
 */
type Row = { id: string; status: string }
const columns = createDataTableColumnHelper<Row>()
const filters = createDataTableFilterHelper<Row>()

const Table = ({ content, loading = false }: { content?: ReactNode; loading?: boolean }) => {
  const instance = useDataTable<Row>({
    data: loading ? [] : [{ id: "1", status: "sent" }],
    isLoading: loading,
    columns: [columns.accessor("status", { header: "Status" })],
    getRowId: (row) => row.id,
    rowCount: 1,
    filters: [
      filters.accessor("status", {
        type: "select",
        label: "Status",
        options: [{ label: "Sent", value: "sent" }],
      }),
    ],
    filtering: { state: {}, onFilteringChange: () => undefined },
  })

  // `createElement` cannot carry the type of the rows from the instance to the table.
  const Root = DataTable as ComponentType<{ instance: unknown; children?: ReactNode }>

  return createElement(
    TooltipProvider,
    null,
    createElement(
      Root,
      { instance },
      createElement(
        DataTable.Toolbar,
        { alwaysShowFilterBar: true, filterBarContent: content },
        "heading"
      ),
      createElement(DataTable.Table)
    )
  )
}

const render = (props: { content?: ReactNode; loading?: boolean } = {}) =>
  renderToStaticMarkup(createElement(Table, props))

/** Each element whose class list holds the token `border-t`: its markup from the tag on. */
const borderTopElements = (markup: string): string[] =>
  [...markup.matchAll(/<div class="([^"]*)"/g)]
    .filter((match) => match[1].split(/\s+/).includes("border-t"))
    .map((match) => markup.slice(match.index))

/** `:has(>div:only-child:empty)` for an element at the start of `markup`. */
const holdsOnlyAnEmptyDiv = (element: string): boolean =>
  /^<div class="[^"]*"><div class="[^"]*"><\/div><\/div>/.test(element)

test("the container hides an element of class border-t whose only child is an empty div", () => {
  assert.deepEqual(TABLE_CONTAINER_CLASS.split(" "), [
    "divide-y",
    "p-0",
    "[&_.border-t:has(>div:only-child:empty)]:hidden",
  ])
})

test("the rule matches the filter bar while it is empty, and no other element of the table", () => {
  const elements = borderTopElements(render())

  assert.equal(elements.length, 1)
  assert.equal(holdsOnlyAnEmptyDiv(elements[0]), true)
})

test("the rule matches the skeleton of the bar while the table loads without rows", () => {
  const elements = borderTopElements(render({ loading: true }))

  assert.equal(elements.length, 1)
  assert.equal(holdsOnlyAnEmptyDiv(elements[0]), true)
})

// An active filter is not rendered here: the bar copies the filters of the
// table into its own state in an effect, which a server render never runs.
// Each one is a chip in the row of filters, so that row is no longer empty.
test("the rule does not match the bar once it has content", () => {
  const elements = borderTopElements(render({ content: "note" }))

  assert.equal(elements.length, 1)
  assert.equal(holdsOnlyAnEmptyDiv(elements[0]), false)
})

test("every section with a table of the dashboard uses the rule", () => {
  const components = path.resolve(__dirname, "../components")
  const sections = [
    "activity/notifications-section.tsx",
    "activity/webhook-events-section.tsx",
    "settings/templates-section.tsx",
  ]

  for (const file of sections) {
    const source = readFileSync(path.join(components, file), "utf8")

    assert.match(source, /<DataTable\b/, file)
    assert.doesNotMatch(source, /<Container className="divide-y p-0">/, file)
    assert.match(
      source,
      /\[&_\.border-t:has\(>div:only-child:empty\)\]:hidden|TABLE_CONTAINER_CLASS\}/,
      file
    )
  }
})
