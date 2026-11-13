import { Navigate, useParams } from "react-router-dom"
import { PostalSendTestModal } from "../../../../../components/settings/send-test-modal"
import { isSendablePostalTemplate } from "../../../../../lib/template-reference"

// The template is a path segment, not a query, so closing the modal returns
// to `/settings/postal` without a stray parameter.
const PostalSendTestTemplate = () => {
  const { template } = useParams()

  // An unknown or unsendable name (a stale or edited link) opens the
  // template-less form instead.
  if (!isSendablePostalTemplate(template)) {
    return <Navigate to="/settings/postal/send-test" replace />
  }

  return <PostalSendTestModal template={template} />
}

export default PostalSendTestTemplate
