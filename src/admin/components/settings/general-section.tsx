import { ArrowUpRightOnBox, PaperPlane, PencilSquare } from "@medusajs/icons"
import {
  Alert,
  Badge,
  Container,
  Heading,
  Skeleton,
  StatusBadge,
  Text,
} from "@medusajs/ui"
import { ActionMenu, SectionRow } from "@medusajs/dashboard/components"
import { useTranslation } from "react-i18next"
import type { AdminPostalSettingsResponse } from "../../../lib/postal-admin-api"
import { usePostalHealth } from "../../hooks/api/postal"
import { SecretStatusBadge } from "../common/secret-status-badge"

const POSTAL_DOCS_URL = "https://docs.postalserver.io/"
const POSTAL_WEBHOOK_DOCS_URL = "https://docs.postalserver.io/developer/webhooks"

const openExternal = (url: string) => {
  window.open(url, "_blank", "noopener,noreferrer")
}

type GeneralSectionProps = {
  settings?: AdminPostalSettingsResponse["settings"]
}

const HealthBadge = () => {
  const { t } = useTranslation("postal")
  const { health, isPending, isError, error } = usePostalHealth()

  if (isError) {
    throw error
  }

  if (isPending || !health) {
    return <StatusBadge color="grey">{t("health.checking")}</StatusBadge>
  }

  return health.status === "ok" ? (
    <StatusBadge color="green">{t("health.active")}</StatusBadge>
  ) : (
    <StatusBadge color="red">{t("health.unavailable")}</StatusBadge>
  )
}

export const GeneralSection = ({ settings }: GeneralSectionProps) => {
  const { t } = useTranslation("postal")

  const value = (text: string | null | undefined) =>
    settings ? text : <Skeleton className="h-5 w-40" />

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading>{t("settings.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("settings.description")}
          </Text>
        </div>
        <div className="flex items-center gap-x-2">
          <HealthBadge />
          <ActionMenu
            groups={[
              {
                actions: [
                  {
                    icon: <PencilSquare />,
                    label: t("actions.edit"),
                    to: "edit",
                  },
                  {
                    icon: <PaperPlane />,
                    label: t("settings.actions.sendTest"),
                    to: "send-test",
                  },
                ],
              },
              {
                actions: [
                  {
                    icon: <ArrowUpRightOnBox />,
                    label: t("settings.actions.postalDocs"),
                    onClick: () => openExternal(POSTAL_DOCS_URL),
                  },
                  {
                    icon: <ArrowUpRightOnBox />,
                    label: t("settings.actions.webhookDocs"),
                    onClick: () => openExternal(POSTAL_WEBHOOK_DOCS_URL),
                  },
                ],
              },
            ]}
          />
        </div>
      </div>
      {settings?.pending_restart && (
        <div className="px-6 py-4">
          <Alert variant="warning">{t("settings.restartNotice")}</Alert>
        </div>
      )}
      <SectionRow title={t("settings.fields.from")} value={value(settings?.from)} />
      <SectionRow
        title={t("settings.fields.baseUrl")}
        value={value(settings?.base_url)}
      />
      <SectionRow
        title={t("settings.fields.testTo")}
        value={value(settings?.test_to)}
      />
      <SectionRow
        title={t("settings.fields.transport")}
        value={
          <Badge size="2xsmall">{t("settings.transportValue")}</Badge>
        }
      />
      <SectionRow
        title={t("settings.fields.apiKey")}
        value={
          settings ? (
            <SecretStatusBadge configured={settings.configured.api_key} />
          ) : (
            <Skeleton className="h-5 w-24" />
          )
        }
      />
    </Container>
  )
}
