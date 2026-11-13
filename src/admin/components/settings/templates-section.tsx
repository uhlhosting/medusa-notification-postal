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
                    to: `send-test?template=${row.template}`,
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
        cell: ({ getValue }) => (
          <div className="flex min-w-0 flex-col py-2">
            <Text size="small" leading="compact" weight="plus">
              {t(`templates.items.${getValue()}.label`)}
            </Text>
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {t(`templates.items.${getValue()}.purpose`)}
            </Text>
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
      columnHelper.accessor("source", {
        header: t("templates.columns.source"),
        cell: ({ getValue }) => (
          <Text size="small" leading="compact">
            {t(`templates.source.${getValue()}`)}
          </Text>
        ),
      }),
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => <RowActions row={row.original} />,
      }),
    ],
    [t]
  )

  return (
    <Container className="divide-y p-0">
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
        <InlineTip label={t("templates.workflowTip.label")}>
          <Trans
            ns="postal"
            i18nKey="templates.workflowTip.body"
            components={[<Code key="event" />, <Code key="run" />]}
          />
        </InlineTip>
      </div>
    </Container>
  )
}
