import { RouteFocusModal } from "@medusajs/dashboard/components"
import { useSearchParams } from "react-router-dom"
import { SendTestForm } from "../../../../components/settings/send-test-form"
import { usePostalSettings } from "../../../../hooks/api/postal"
import { isSendablePostalTemplate } from "../../../../lib/template-reference"

const DEFAULT_TEMPLATE = "postal-admin-test"

// Test sends go only through `POST /admin/postal/send-test`, which runs
// `sendPostalTestWorkflow` (AGENTS.md invariant 5) and never saves settings.
const PostalSendTest = () => {
  const [searchParams] = useSearchParams()
  const { settings, isPending, isError, error } = usePostalSettings()

  if (isError) {
    throw error
  }

  const requested = searchParams.get("template")
  const template = isSendablePostalTemplate(requested)
    ? requested
    : DEFAULT_TEMPLATE

  return (
    <RouteFocusModal>
      {!isPending && settings && (
        <SendTestForm settings={settings} initialTemplate={template} />
      )}
    </RouteFocusModal>
  )
}

export default PostalSendTest
