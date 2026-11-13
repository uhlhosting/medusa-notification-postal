import { RouteDrawer } from "@medusajs/dashboard/components"
import { useParams } from "react-router-dom"
import { MessageDetails } from "../../../../../../components/activity/message-details"

const PostalMessageDrawer = () => {
  const { id } = useParams()

  return (
    <RouteDrawer>
      <MessageDetails id={id!} />
    </RouteDrawer>
  )
}

export default PostalMessageDrawer
