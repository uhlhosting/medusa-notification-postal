/**
 * The class of the `Container` a section puts the dashboard's `DataTable`
 * in.
 *
 * The dashboard's `DataTable` keeps the filter bar of `@medusajs/ui` on
 * screen whenever the table has filters (`alwaysShowFilterBar`), so that
 * adding one does not move the rows. A section cannot switch that off: the
 * table offers no property for it. Until a filter is added the bar is an
 * empty bordered band of about 45px between the heading and the column
 * headers. This class hides the bar while it is empty, and only then: an
 * active filter or the "clear all" button bring it back.
 *
 * The rule relies on the markup of `DataTableFilterBar` of `@medusajs/ui`:
 * the bar is the only `border-t` element of the table, and when empty it
 * holds a single empty `div` (the row of filters; the skeleton has the same
 * shape). `list-table.test.ts` checks that markup in the installed
 * `@medusajs/ui`, so a release that changes it fails the tests, not the page.
 *
 * One literal string: the host's Tailwind finds it by scanning the built
 * plugin.
 */
export const TABLE_CONTAINER_CLASS =
  "divide-y p-0 [&_.border-t:has(>div:only-child:empty)]:hidden"
