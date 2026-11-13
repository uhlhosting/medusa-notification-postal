import { RouteDrawer } from "@medusajs/dashboard/components"
import { Navigate, useParams } from "react-router-dom"
import { isPostalTemplateName } from "../../../../../../lib/postal-template-examples"
import { TemplatePreview } from "../../../../../components/settings/template-preview"

const PostalTemplatePreview = () => {
  const { name } = useParams()

  // An unknown name (a stale or edited link) leads back to the template list.
  if (!name || !isPostalTemplateName(name)) {
    return <Navigate to="/settings/postal" replace />
  }

  return (
    <RouteDrawer>
      <TemplatePreview template={name} />
    </RouteDrawer>
  )
}

export default PostalTemplatePreview
