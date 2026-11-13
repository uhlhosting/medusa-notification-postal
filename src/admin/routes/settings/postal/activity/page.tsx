import { LayoutComposer } from "@medusajs/dashboard/components"
import { EndpointSection } from "../../../../components/activity/endpoint-section"
import { NotificationsSection } from "../../../../components/activity/notifications-section"
import { WebhookEventsSection } from "../../../../components/activity/webhook-events-section"
import { PostalBreadcrumb } from "../../../../components/common/postal-breadcrumb"

// A nested settings page: it has no sidebar entry and is reached from the
// Postal settings page. Entry ids are permanent (saved layouts use them).
const PostalActivityPage = () => (
  <LayoutComposer
    widgetsZonePrefix="postal.activity"
    preferredLayoutId="core:single-column"
    sections={{
      main: (
        <>
          <LayoutComposer.Entry id="postal:activity-notifications">
            <NotificationsSection />
          </LayoutComposer.Entry>
          <LayoutComposer.Entry id="postal:activity-webhook-events">
            <WebhookEventsSection />
          </LayoutComposer.Entry>
          <LayoutComposer.Entry id="postal:activity-endpoint">
            <EndpointSection />
          </LayoutComposer.Entry>
        </>
      ),
    }}
  />
)

export const handle = {
  label: "activity.title",
  translationNs: "postal",
  breadcrumb: () => <PostalBreadcrumb page="activity" />,
}

export default PostalActivityPage
