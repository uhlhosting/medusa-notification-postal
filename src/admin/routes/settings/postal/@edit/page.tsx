import { Heading, Text } from "@medusajs/ui"
import { RouteDrawer } from "@medusajs/dashboard/components"
import { useTranslation } from "react-i18next"
import { EditSettingsForm } from "../../../../components/settings/edit-settings-form"
import { usePostalSettings } from "../../../../hooks/api/postal"

const PostalSettingsEdit = () => {
  const { t } = useTranslation("postal")
  const { settings, isPending, isError, error } = usePostalSettings()

  if (isError) {
    throw error
  }

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>{t("edit.title")}</Heading>
        </RouteDrawer.Title>
        <RouteDrawer.Description asChild>
          <Text size="small" className="text-ui-fg-subtle">
            {t("edit.description")}
          </Text>
        </RouteDrawer.Description>
      </RouteDrawer.Header>
      {!isPending && settings && <EditSettingsForm settings={settings} />}
    </RouteDrawer>
  )
}

export default PostalSettingsEdit
