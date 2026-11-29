import { Eye } from "@medusajs/icons"
import {
  Code,
  Container,
  StatusBadge,
  Text,
  createDataTableColumnHelper,
  createDataTableFilterHelper,
} from "@medusajs/ui"
import { ActionMenu, DataTable } from "@medusajs/dashboard/components"
import { useDate, useQueryParams } from "@medusajs/dashboard/hooks"
import { keepPreviousData } from "@tanstack/react-query"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import type { AdminPostalWebhookEventsResponse } from "../../../lib/postal-admin-api"
import { POSTAL_WEBHOOK_STATUSES } from "../../../lib/postal-webhook-activity"
import { usePostalWebhookEvents } from "../../hooks/api/postal"
import { toPostalMessageId } from "../../lib/postal-message"
import { WEBHOOK_STATUS_COLOR, isWebhookStatus } from "../../lib/postal-status"
import {
  ACTIVITY_PAGE_SIZE,
  WEBHOOK_EVENTS_TABLE_PREFIX,
  toWebhookEventsQuery,
} from "../../lib/table-queries"
import { TABLE_CONTAINER_CLASS } from "../../lib/list-table"

type WebhookEvent = AdminPostalWebhookEventsResponse["events"][number]

const columnHelper = createDataTableColumnHelper<WebhookEvent>()
const filterHelper = createDataTableFilterHelper<WebhookEvent>()

const RowActions = ({ messageId }: { messageId: string | null }) => {
  const { t } = useTranslation("postal")
  const id = toPostalMessageId(messageId)

  if (!id) {
    return null
  }

  return (
    <ActionMenu
      groups={[
        {
          actions: [
            {
              icon: <Eye />,
              label: t("deliveries.viewMessage"),
              to: `messages/${id}`,
            },
          ],
        },
      ]}
    />
  )
}

/** Recorded Postal callbacks: the six activity fields only (invariant 25). */
export const WebhookEventsSection = () => {
  const { t } = useTranslation("postal")
  const { getFullDate } = useDate()
  const params = useQueryParams(
    ["offset", "q", "status"],
    WEBHOOK_EVENTS_TABLE_PREFIX
  )
  const query = toWebhookEventsQuery(params)

  const { events, count, isLoading, isError, error } = usePostalWebhookEvents(
    query,
    { placeholderData: keepPreviousData }
  )

  const filters = useMemo(
    () => [
      filterHelper.accessor("status", {
        type: "radio",
        label: t("fields.status"),
        options: POSTAL_WEBHOOK_STATUSES.map((status) => ({
          label: t(`events.status.${status}`),
          value: status,
        })),
      }),
    ],
    [t]
  )

  const columns = useMemo(
    () => [
      columnHelper.accessor("event_type", {
        header: t("events.columns.event"),
        cell: ({ getValue }) => <Code>{getValue()}</Code>,
      }),
      columnHelper.accessor("status", {
        header: t("fields.status"),
        cell: ({ getValue }) => {
          const status = getValue()

          return isWebhookStatus(status) ? (
            <StatusBadge color={WEBHOOK_STATUS_COLOR[status]}>
              {t(`events.status.${status}`)}
            </StatusBadge>
          ) : (
            <StatusBadge color="grey">{status}</StatusBadge>
          )
        },
      }),
      columnHelper.accessor("message_id", {
        header: t("events.columns.messageId"),
        cell: ({ getValue }) => (
          <Text size="small" leading="compact">
            {getValue() || "-"}
          </Text>
        ),
      }),
      columnHelper.accessor("created_at", {
        header: t("events.columns.receivedAt"),
        cell: ({ getValue }) => (
          <Text size="small" leading="compact">
            {getFullDate({ date: getValue(), includeTime: true })}
          </Text>
        ),
      }),
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => <RowActions messageId={row.original.message_id} />,
      }),
    ],
    [t, getFullDate]
  )

  if (isError) {
    throw error
  }

  return (
    <Container className={TABLE_CONTAINER_CLASS}>
      <DataTable
        data={events}
        columns={columns}
        filters={filters}
        getRowId={(row) => row.id}
        rowCount={count}
        pageSize={ACTIVITY_PAGE_SIZE}
        isLoading={isLoading}
        heading={t("events.title")}
        headingLevel="h2"
        subHeading={t("events.description")}
        prefix={WEBHOOK_EVENTS_TABLE_PREFIX}
        emptyState={{
          empty: {
            heading: t("events.empty.heading"),
            description: t("events.empty.description"),
          },
          filtered: {
            heading: t("events.filtered.heading"),
            description: t("events.filtered.description"),
          },
        }}
      />
    </Container>
  )
}
