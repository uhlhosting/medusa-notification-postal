import { RouteFocusModal } from "@medusajs/dashboard/components"
import { useTranslation } from "react-i18next"
import type { PostalTemplateName } from "../../../lib/postal-template-examples"
import { usePostalSettings } from "../../hooks/api/postal"
import { SendTestForm } from "./send-test-form"

const DEFAULT_TEMPLATE: PostalTemplateName = "postal-admin-test"

type PostalSendTestModalProps = {
  template?: PostalTemplateName
}

/**
 * The route-bound send-test modal. Each page that opens it registers its own
 * `send-test` child route, so closing it returns to that page (`..`).
 *
 * Test sends go only through `POST /admin/postal/send-test`, which runs
 * `sendPostalTestWorkflow` (AGENTS.md invariant 5) and never saves settings.
 */
export const PostalSendTestModal = ({
  template = DEFAULT_TEMPLATE,
}: PostalSendTestModalProps) => {
  const { t } = useTranslation("postal")
  const { settings, isPending, isError, error } = usePostalSettings()

  if (isError) {
    throw error
  }

  return (
    <RouteFocusModal>
      {!isPending && settings ? (
        <SendTestForm settings={settings} initialTemplate={template} />
      ) : (
        // The dialog needs an accessible title while the form is loading.
        <RouteFocusModal.Title className="sr-only">
          {t("sendTest.title")}
        </RouteFocusModal.Title>
      )}
    </RouteFocusModal>
  )
}
