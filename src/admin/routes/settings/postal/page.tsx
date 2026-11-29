import { defineRouteConfig } from "@medusajs/admin-sdk"
import { LayoutComposer } from "@medusajs/dashboard/components"
import { PostalBreadcrumb } from "../../../components/common/postal-breadcrumb"
import { GeneralSection } from "../../../components/settings/general-section"
import { TemplatesSection } from "../../../components/settings/templates-section"
import { WebhookSection } from "../../../components/settings/webhook-section"
import { usePostalSettings } from "../../../hooks/api/postal"

const PostalSettingsPage = () => {
  const { settings, isError, error } = usePostalSettings()

  // A failed load must never render values (or an edit route) built from
  // missing data; the route's error boundary reports it.
  if (isError) {
    throw error
  }

  // Entry ids are permanent: users' saved layouts are keyed by them.
  return (
    <LayoutComposer
      widgetsZonePrefix="postal.settings"
      preferredLayoutId="core:two-column"
      data={settings}
      sections={{
        main: (
          <>
            <LayoutComposer.Entry id="postal:settings-general">
              <GeneralSection settings={settings} />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="postal:settings-templates">
              <TemplatesSection />
            </LayoutComposer.Entry>
          </>
        ),
        side: (
          <LayoutComposer.Entry id="postal:settings-webhook">
            <WebhookSection settings={settings} />
          </LayoutComposer.Entry>
        ),
      }}
    />
  )
}

export const config = defineRouteConfig({
  label: "nav.settings",
  translationNs: "postal",
})

export const handle = {
  breadcrumb: () => <PostalBreadcrumb page="settings" />,
}

export default PostalSettingsPage
