import { ListBullet } from "@medusajs/icons"
import { Code, Container, Heading, Skeleton, Text } from "@medusajs/ui"
import { SectionRow, SidebarLink } from "@medusajs/dashboard/components"
import { useTranslation } from "react-i18next"
import type { AdminPostalSettingsResponse } from "../../../lib/postal-admin-api"
import { SecretStatusBadge } from "../common/secret-status-badge"

// The callback URL embeds the webhook token, so the settings surface names
// the path pattern only and links to the Activity page, the one place that
// shows the full URL (AGENTS.md invariants 8 and 24).
//
// The pattern is wider than the value column of the side section (188px at
// 1280px), so it is written in two parts and wraps between them, after the
// last slash, never inside "<token>".
const WEBHOOK_CALLBACK_PATTERN = ["/postal/webhooks/", "<token>"] as const

type WebhookSectionProps = {
  settings?: AdminPostalSettingsResponse["settings"]
}

export const WebhookSection = ({ settings }: WebhookSectionProps) => {
  const { t } = useTranslation("postal")

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("webhook.title")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t("webhook.description")}
        </Text>
      </div>
      <SectionRow
        title={t("webhook.fields.path")}
        value={
          <Code className="flex-wrap">
            {WEBHOOK_CALLBACK_PATTERN.map((part) => (
              <span key={part}>{part}</span>
            ))}
          </Code>
        }
      />
      <SectionRow
        title={t("webhook.fields.token")}
        value={
          settings ? (
            <SecretStatusBadge configured={settings.configured.webhook_token} />
          ) : (
            <Skeleton className="h-5 w-24" />
          )
        }
      />
      <div className="pt-2">
        <SidebarLink
          to="activity"
          labelKey={t("webhook.activityLink.label")}
          descriptionKey={t("webhook.activityLink.description")}
          icon={<ListBullet />}
        />
      </div>
    </Container>
  )
}
