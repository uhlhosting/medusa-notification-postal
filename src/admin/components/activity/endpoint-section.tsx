import { Code, Container, Copy, Heading, InlineTip, Skeleton, Text } from "@medusajs/ui"
import { SectionRow } from "@medusajs/dashboard/components"
import { useTranslation } from "react-i18next"
import { usePostalSettings, usePostalWebhookUrl } from "../../hooks/api/postal"

/**
 * The one place that shows the tokenized callback URL (AGENTS.md invariant 8).
 * The server builds it from its configured origin only (invariant 10); the
 * page never assembles a URL from its own location.
 */
export const EndpointSection = () => {
  const { t } = useTranslation("postal")
  const settingsQuery = usePostalSettings()
  const hasToken = settingsQuery.settings?.configured.webhook_token === true

  // Without POSTAL_WEBHOOK_TOKEN the route answers 404 by contract, so it is
  // only asked once the settings report a configured token.
  const { webhook, isPending, isError, error } = usePostalWebhookUrl({
    enabled: hasToken,
  })

  if (settingsQuery.isError) {
    throw settingsQuery.error
  }

  if (isError) {
    throw error
  }

  const renderBody = () => {
    if (!settingsQuery.settings) {
      return <SectionRow title={t("endpoint.url")} value={<Skeleton className="h-5 w-64" />} />
    }

    if (!hasToken) {
      return (
        <div className="px-6 py-4">
          <InlineTip variant="warning" label={t("endpoint.tokenMissing.label")}>
            {t("endpoint.tokenMissing.body")}
          </InlineTip>
        </div>
      )
    }

    if (isPending || !webhook) {
      return <SectionRow title={t("endpoint.url")} value={<Skeleton className="h-5 w-64" />} />
    }

    const url = webhook.callback_url ?? webhook.path

    return (
      <>
        <SectionRow
          title={t("endpoint.url")}
          value={<Code className="[overflow-wrap:anywhere]">{url}</Code>}
          actions={<Copy content={url} />}
        />
        {!webhook.callback_url && (
          <div className="px-6 py-4">
            <InlineTip label={t("endpoint.originMissing.label")}>
              {t("endpoint.originMissing.body")}
            </InlineTip>
          </div>
        )}
      </>
    )
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("endpoint.title")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t("endpoint.description")}
        </Text>
      </div>
      {renderBody()}
    </Container>
  )
}
