import { Eye, PaperPlane } from "@medusajs/icons"
import {
  Badge,
  Code,
  Container,
  InlineTip,
  Text,
  createDataTableColumnHelper,
  createDataTableFilterHelper,
} from "@medusajs/ui"
import { ActionMenu, DataTable } from "@medusajs/dashboard/components"
import { useQueryParams } from "@medusajs/dashboard/hooks"
import { useMemo } from "react"
import { Trans, useTranslation } from "react-i18next"
import {
  POSTAL_TEMPLATE_AUDIENCES,
  getPostalTemplateReferenceRows,
  type PostalTemplateAudience,
  type PostalTemplateReferenceRow,
} from "../../lib/template-reference"
import { TruncatedText } from "../common/truncated-text"
import {
  TEMPLATES_TABLE_PREFIX,
  toFilterValues,
} from "../../lib/table-queries"

const AUDIENCE_COLOR: Record<
  PostalTemplateAudience,
  "blue" | "green" | "orange" | "grey"
> = {
  auth: "blue",
  commerce: "green",
  ops: "orange",
  shared: "grey",
}

/**
 * The widest the template column gets. Its two lines are free text (the
 * German purposes run to 363px); a line that is cut shows its whole text as
 * a tooltip (`TruncatedText`).
 *
 * The table has to fit the main column of the settings page, which is the
 * narrowest where the page is two columns: 580px at 1280px. Beside the
 * template the audience needs 147px, the events 249px and the row actions
 * 52px, so:
 *
 * - below `xl` the page is one column and the card at least 744px (at
 *   768px): all four are drawn, 688px;
 * - from `xl` to `2xl` the card is 580px to 835px: the audience is not drawn
 *   (`TEMPLATES_CONTAINER_CLASS`), 541px. The filter of the table and the
 *   preview of a template still name it;
 * - from `2xl` (1536px) the card is 836px: all four again.
 *
 * The source of a template is not a column: with it the table fits none of
 * these widths. The preview of a template shows it.
 */
export const TEMPLATE_COLUMN_MAX = 240

/**
 * The class of the section's `Container`. `@medusajs/ui` gives a cell no
 * class of its column, so the audience is named by its place, the second
 * column. The rule before it is that of `TABLE_CONTAINER_CLASS`, which hides
 * the filter bar while it is empty. One literal string: the host's Tailwind
 * finds it by scanning the built plugin.
 */
export const TEMPLATES_CONTAINER_CLASS =
  "divide-y p-0 [&_.border-t:has(>div:only-child:empty)]:hidden xl:max-2xl:[&_tr>:nth-child(2)]:hidden"

const columnHelper = createDataTableColumnHelper<PostalTemplateReferenceRow>()
const filterHelper = createDataTableFilterHelper<PostalTemplateReferenceRow>()

const RowActions = ({ row }: { row: PostalTemplateReferenceRow }) => {
  const { t } = useTranslation("postal")

  return (
    <ActionMenu
      groups={[
        {
          actions: [
            {
              icon: <Eye />,
              label: t("templates.actions.preview"),
              to: `templates/${row.template}`,
            },
            // `default` documents the fallback; it cannot be sent as a test.
            ...(row.template === "default"
              ? []
              : [
                  {
                    icon: <PaperPlane />,
                    label: t("settings.actions.sendTest"),
                    to: `send-test/${row.template}`,
                  },
                ]),
          ],
        },
      ]}
    />
  )
}

/**
 * The built-in templates. The list is static, so search and the audience
 * filter run here; their state lives in the URL like any dashboard table.
 */
export const TemplatesSection = () => {
  const { t } = useTranslation("postal")
  const { q, audience } = useQueryParams(["q", "audience"], TEMPLATES_TABLE_PREFIX)
  const rows = useMemo(() => getPostalTemplateReferenceRows(), [])

  const visibleRows = useMemo(() => {
    const audiences = toFilterValues(audience)
    const needle = q?.trim().toLowerCase()

    return rows.filter((row) => {
      if (audiences.length && !audiences.includes(row.audience)) {
        return false
      }

      if (!needle) {
        return true
      }

      return [
        row.template,
        t(`templates.items.${row.template}.label`),
        t(`templates.items.${row.template}.purpose`),
        ...row.events,
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    })
  }, [rows, q, audience, t])

  const filters = useMemo(
    () => [
      filterHelper.accessor("audience", {
        type: "select",
        label: t("templates.columns.audience"),
        options: POSTAL_TEMPLATE_AUDIENCES.map((value) => ({
          label: t(`templates.audience.${value}`),
          value,
        })),
      }),
    ],
    [t]
  )

  const columns = useMemo(
    () => [
      columnHelper.accessor("template", {
        header: t("templates.columns.template"),
        maxSize: TEMPLATE_COLUMN_MAX,
        cell: ({ getValue }) => (
          <div className="flex min-w-0 flex-col py-2">
            <TruncatedText weight="plus">
              {t(`templates.items.${getValue()}.label`)}
            </TruncatedText>
            <TruncatedText className="text-ui-fg-subtle">
              {t(`templates.items.${getValue()}.purpose`)}
            </TruncatedText>
          </div>
        ),
      }),
      columnHelper.accessor("audience", {
        header: t("templates.columns.audience"),
        cell: ({ getValue }) => (
          <Badge size="2xsmall" color={AUDIENCE_COLOR[getValue()]}>
            {t(`templates.audience.${getValue()}`)}
          </Badge>
        ),
      }),
      columnHelper.accessor("events", {
        header: t("templates.columns.event"),
        cell: ({ getValue }) => {
          const events = getValue()

          return events.length ? (
            <div className="flex flex-wrap gap-1">
              {events.map((event) => (
                <Code key={event}>{event}</Code>
              ))}
            </div>
          ) : (
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {t("templates.anyEvent")}
            </Text>
          )
        },
      }),
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => <RowActions row={row.original} />,
      }),
    ],
    [t]
  )

  return (
    <Container className={TEMPLATES_CONTAINER_CLASS}>
      <DataTable
        data={visibleRows}
        columns={columns}
        filters={filters}
        getRowId={(row) => row.template}
        rowCount={visibleRows.length}
        rowHref={(row) => `/settings/postal/templates/${row.template}`}
        heading={t("templates.title")}
        headingLevel="h2"
        subHeading={t("templates.description")}
        prefix={TEMPLATES_TABLE_PREFIX}
        enablePagination={false}
        emptyState={{
          filtered: {
            heading: t("templates.empty.heading"),
            description: t("templates.empty.description"),
          },
        }}
      />
      <div className="px-6 py-4">
        <InlineTip label={t("templates.sendTip.label")}>
          <Trans
            ns="postal"
            i18nKey="templates.sendTip.body"
            components={[<Code key="content" />, <Code key="trigger" />]}
          />
        </InlineTip>
      </div>
    </Container>
  )
}
