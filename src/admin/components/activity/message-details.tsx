import {
  Button,
  CodeBlock,
  Container,
  Copy,
  Heading,
  Skeleton,
  StatusBadge,
  Text,
} from "@medusajs/ui"
import { RouteDrawer, SectionRow } from "@medusajs/dashboard/components"
import { useDate } from "@medusajs/dashboard/hooks"
import { useTranslation } from "react-i18next"
import {
  usePostalMessage,
  type PostalMessageDelivery,
} from "../../hooks/api/postal"
import { fromEpochSeconds } from "../../lib/postal-message"
import {
  POSTAL_MESSAGE_STATUS_COLOR,
  toPostalMessageStatus,
} from "../../lib/postal-status"

const PostalStatusBadge = ({ status }: { status?: string | null }) => {
  const { t } = useTranslation("postal")
  const known = toPostalMessageStatus(status)

  if (!status) {
    return null
  }

  return known ? (
    <StatusBadge color={POSTAL_MESSAGE_STATUS_COLOR[known]}>
      {t(`message.status.${known}`)}
    </StatusBadge>
  ) : (
    <StatusBadge color="grey">{status}</StatusBadge>
  )
}

const DeliveryAttempt = ({ delivery }: { delivery: PostalMessageDelivery }) => {
  const { t } = useTranslation("postal")
  const { getFullDate } = useDate()
  const time = fromEpochSeconds(delivery.timestamp)

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-2 px-4 py-3">
        <PostalStatusBadge status={delivery.status} />
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {time ? getFullDate({ date: time, includeTime: true }) : "-"}
        </Text>
      </div>
      {delivery.details && (
        <div className="px-4 py-3">
          <Text size="small" leading="compact" className="break-words">
            {delivery.details}
          </Text>
        </div>
      )}
      {delivery.output && (
        <div className="px-4 py-3">
          <CodeBlock
            snippets={[
              {
                label: t("message.output"),
                language: "text",
                code: delivery.output,
                hideLineNumbers: true,
              },
            ]}
          >
            <CodeBlock.Header />
            <CodeBlock.Body className="max-h-[240px] overflow-auto" />
          </CodeBlock>
        </div>
      )}
    </Container>
  )
}

type MessageDetailsProps = {
  id: string
}

/**
 * One Postal message, fetched live from Postal through the provider
 * (AGENTS.md invariant 13). Nothing here is stored by the plugin.
 */
export const MessageDetails = ({ id }: MessageDetailsProps) => {
  const { t } = useTranslation("postal")
  const { getFullDate } = useDate()
  const { message, isPending, isError, error } = usePostalMessage(id)

  if (isError) {
    throw error
  }

  const details = message?.details
  const sentAt = fromEpochSeconds(details?.timestamp)
  const loading = <Skeleton className="h-5 w-40" />

  return (
    <>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>{t("message.title")}</Heading>
        </RouteDrawer.Title>
        <RouteDrawer.Description asChild>
          <Text size="small" className="text-ui-fg-subtle">
            {t("message.description", { id })}
          </Text>
        </RouteDrawer.Description>
      </RouteDrawer.Header>
      <RouteDrawer.Body className="flex flex-1 flex-col overflow-y-auto p-0">
        <div className="divide-y">
          <SectionRow
            title={t("fields.status")}
            value={
              isPending ? loading : (
                <PostalStatusBadge status={message?.status?.status} />
              )
            }
          />
          <SectionRow
            title={t("message.fields.subject")}
            value={isPending ? loading : details?.subject}
          />
          <SectionRow
            title={t("message.fields.from")}
            value={isPending ? loading : details?.mail_from}
          />
          <SectionRow
            title={t("message.fields.to")}
            value={isPending ? loading : details?.rcpt_to}
          />
          <SectionRow
            title={t("message.fields.tag")}
            value={isPending ? loading : details?.tag}
          />
          <SectionRow
            title={t("message.fields.sentAt")}
            value={
              isPending
                ? loading
                : sentAt && getFullDate({ date: sentAt, includeTime: true })
            }
          />
          <SectionRow
            title={t("message.fields.messageId")}
            value={isPending ? loading : details?.message_id}
            actions={
              details?.message_id ? (
                <Copy content={details.message_id} />
              ) : undefined
            }
          />
        </div>
        <div className="flex flex-col gap-y-3 px-6 py-4">
          <Text size="small" leading="compact" weight="plus">
            {t("message.deliveries")}
          </Text>
          {isPending ? (
            <Skeleton className="h-24 w-full" />
          ) : message?.deliveries.length ? (
            message.deliveries.map((delivery) => (
              <DeliveryAttempt key={delivery.id} delivery={delivery} />
            ))
          ) : (
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {t("message.noDeliveries")}
            </Text>
          )}
        </div>
      </RouteDrawer.Body>
      <RouteDrawer.Footer>
        <div className="flex items-center justify-end">
          <RouteDrawer.Close asChild>
            <Button size="small" variant="secondary" type="button">
              {t("actions.close")}
            </Button>
          </RouteDrawer.Close>
        </div>
      </RouteDrawer.Footer>
    </>
  )
}
