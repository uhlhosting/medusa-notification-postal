import { Eye } from "@medusajs/icons"
import {
  Badge,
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
import { useLocation } from "react-router-dom"
import type { AdminPostalNotification } from "../../../lib/postal-admin-api"
import { usePostalNotifications } from "../../hooks/api/postal"
import { toPostalMessageId } from "../../lib/postal-message"
import {
  NOTIFICATION_STATUSES,
  NOTIFICATION_STATUS_COLOR,
  isNotificationStatus,
} from "../../lib/postal-status"
import {
  ACTIVITY_PAGE_SIZE,
  NOTIFICATIONS_TABLE_PREFIX,
  toNotificationsQuery,
} from "../../lib/table-queries"
import { TABLE_CONTAINER_CLASS } from "../../lib/list-table"

const columnHelper = createDataTableColumnHelper<AdminPostalNotification>()
const filterHelper = createDataTableFilterHelper<AdminPostalNotification>()

const RowActions = ({ externalId }: { externalId: string | null }) => {
  const { t } = useTranslation("postal")
  const messageId = toPostalMessageId(externalId)

  if (!messageId) {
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
              to: `messages/${messageId}`,
            },
          ],
        },
      ]}
    />
  )
}

/** Notifications sent through Postal: delivery state only (invariant 25). */
export const NotificationsSection = () => {
  const { t } = useTranslation("postal")
  const { getFullDate } = useDate()
  const { search } = useLocation()
  const params = useQueryParams(
    ["offset", "q", "status"],
    NOTIFICATIONS_TABLE_PREFIX
  )
  const query = toNotificationsQuery(params)

  const { notifications, count, isLoading, isError, error } =
    usePostalNotifications(query, { placeholderData: keepPreviousData })

  const filters = useMemo(
    () => [
      filterHelper.accessor("status", {
        type: "radio",
        label: t("fields.status"),
        options: NOTIFICATION_STATUSES.map((status) => ({
          label: t(`deliveries.status.${status}`),
          value: status,
        })),
      }),
    ],
    [t]
  )

  const columns = useMemo(
    () => [
      columnHelper.accessor("template", {
        header: t("deliveries.columns.template"),
        cell: ({ getValue }) => {
          const template = getValue()

          return template ? <Badge size="2xsmall">{template}</Badge> : "-"
        },
      }),
      columnHelper.accessor("status", {
        header: t("fields.status"),
        cell: ({ getValue }) => {
          const status = getValue()

          return isNotificationStatus(status) ? (
            <StatusBadge color={NOTIFICATION_STATUS_COLOR[status]}>
              {t(`deliveries.status.${status}`)}
            </StatusBadge>
          ) : (
            <StatusBadge color="grey">{status}</StatusBadge>
          )
        },
      }),
      columnHelper.accessor("external_id", {
        header: t("deliveries.columns.messageId"),
        cell: ({ getValue }) => (
          <Text size="small" leading="compact" className="truncate">
            {getValue() || "-"}
          </Text>
        ),
      }),
      columnHelper.accessor("created_at", {
        header: t("deliveries.columns.createdAt"),
        cell: ({ getValue }) => (
          <Text size="small" leading="compact">
            {getFullDate({ date: getValue(), includeTime: true })}
          </Text>
        ),
      }),
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => <RowActions externalId={row.original.external_id} />,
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
        data={notifications}
        columns={columns}
        filters={filters}
        getRowId={(row) => row.id}
        rowCount={count}
        pageSize={ACTIVITY_PAGE_SIZE}
        isLoading={isLoading}
        heading={t("deliveries.title")}
        subHeading={t("deliveries.description")}
        prefix={NOTIFICATIONS_TABLE_PREFIX}
        actions={[
          {
            label: t("settings.actions.sendTest"),
            // The Activity page's own `send-test` child. Carrying the table
            // search lets the modal close back to the same filters and page.
            to: `send-test${search}`,
          },
        ]}
        emptyState={{
          empty: {
            heading: t("deliveries.empty.heading"),
            description: t("deliveries.empty.description"),
          },
          filtered: {
            heading: t("deliveries.filtered.heading"),
            description: t("deliveries.filtered.description"),
          },
        }}
      />
    </Container>
  )
}
