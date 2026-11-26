import { FetchError } from "@medusajs/js-sdk"
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
  type UseMutationOptions,
  type UseQueryOptions,
} from "@tanstack/react-query"
import type {
  AdminPostalHealthResponse,
  AdminPostalNotificationsResponse,
  AdminPostalSendTestResponse,
  AdminPostalSettingsResponse,
  AdminPostalWebhookEventsResponse,
  AdminPostalWebhookUrlResponse,
} from "../../../lib/postal-admin-api"
import type { PostalSettingsBody } from "../../../api/admin/plugin-settings/postal/validators"
import type { AdminGetPostalNotificationsParamsType } from "../../../api/admin/postal/notifications/validators"
import type { PostalSendTestBody } from "../../../api/admin/postal/send-test/validators"
import type { AdminGetPostalWebhookEventsParamsType } from "../../../api/admin/postal/webhooks/validators"
import { sdk } from "../../lib/client"
import { queryKeysFactory } from "../../lib/query-key-factory"

export const postalSettingsQueryKeys = queryKeysFactory("postal_settings")
export const postalHealthQueryKeys = queryKeysFactory("postal_health")
export const postalWebhookUrlQueryKeys = queryKeysFactory("postal_webhook_url")
export const postalNotificationsQueryKeys = queryKeysFactory(
  "postal_notifications"
)
export const postalWebhookEventsQueryKeys = queryKeysFactory(
  "postal_webhook_events"
)
export const postalMessagesQueryKeys = queryKeysFactory("postal_messages")

type QueryOptions<TData, TKey extends QueryKey = QueryKey> = Omit<
  UseQueryOptions<TData, FetchError, TData, TKey>,
  "queryKey" | "queryFn"
>

/**
 * Postal's message record and its delivery attempts, as the provider returns
 * them from `GET /admin/postal/messages/:id` (nothing here is stored).
 */
export type PostalMessageDelivery = {
  id: number
  status?: string | null
  details?: string | null
  output?: string | null
  sent_with_ssl?: boolean | null
  timestamp?: number | null
}

export type AdminPostalMessageResponse = {
  message: {
    id: number
    deliveries: PostalMessageDelivery[]
    status?: {
      status?: string | null
      held?: boolean | null
      last_delivery_attempt?: number | null
    } | null
    details?: {
      rcpt_to?: string | null
      mail_from?: string | null
      subject?: string | null
      message_id?: string | null
      timestamp?: number | null
      tag?: string | null
    } | null
  }
}

export const usePostalSettings = (
  options?: QueryOptions<AdminPostalSettingsResponse>
) => {
  const { data, ...rest } = useQuery({
    queryKey: postalSettingsQueryKeys.details(),
    queryFn: () =>
      sdk.client.fetch<AdminPostalSettingsResponse>(
        "/admin/plugin-settings/postal"
      ),
    ...options,
  })

  return { ...data, ...rest }
}

export const useUpdatePostalSettings = (
  options?: UseMutationOptions<
    AdminPostalSettingsResponse,
    FetchError,
    PostalSettingsBody
  >
) => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (body: PostalSettingsBody) =>
      sdk.client.fetch<AdminPostalSettingsResponse>(
        "/admin/plugin-settings/postal",
        { method: "POST", body }
      ),
    ...options,
    onSuccess: async (data, variables, onMutateResult, context) => {
      queryClient.setQueryData(postalSettingsQueryKeys.details(), data)
      await queryClient.invalidateQueries({
        queryKey: postalSettingsQueryKeys.all,
      })
      await options?.onSuccess?.(data, variables, onMutateResult, context)
    },
  })
}

/**
 * Whether the Postal provider is registered with the Notification module. A
 * `503` is the documented "unavailable" answer (AGENTS.md invariant 18), so it
 * is data, not an error; any other failure is a real error.
 */
export const usePostalHealth = (
  options?: QueryOptions<AdminPostalHealthResponse>
) => {
  const { data, ...rest } = useQuery({
    queryKey: postalHealthQueryKeys.details(),
    queryFn: async () => {
      try {
        return await sdk.client.fetch<AdminPostalHealthResponse>(
          "/admin/postal/health"
        )
      } catch (error) {
        if (error instanceof FetchError && error.status === 503) {
          return { health: { status: "unavailable" } } as const
        }

        throw error
      }
    },
    ...options,
  })

  return { ...data, ...rest }
}

/**
 * The tokenized callback URL. The server answers `404` without
 * `POSTAL_WEBHOOK_TOKEN`, so callers enable it only when the settings report a
 * configured token.
 */
export const usePostalWebhookUrl = (
  options?: QueryOptions<AdminPostalWebhookUrlResponse>
) => {
  const { data, ...rest } = useQuery({
    queryKey: postalWebhookUrlQueryKeys.details(),
    queryFn: () =>
      sdk.client.fetch<AdminPostalWebhookUrlResponse>(
        "/admin/postal/webhook-url"
      ),
    ...options,
  })

  return { ...data, ...rest }
}

export const usePostalNotifications = (
  query: AdminGetPostalNotificationsParamsType,
  options?: QueryOptions<AdminPostalNotificationsResponse>
) => {
  const { data, ...rest } = useQuery({
    queryKey: postalNotificationsQueryKeys.list(query),
    queryFn: () =>
      sdk.client.fetch<AdminPostalNotificationsResponse>(
        "/admin/postal/notifications",
        { query }
      ),
    ...options,
  })

  return { ...data, ...rest }
}

export const usePostalWebhookEvents = (
  query: AdminGetPostalWebhookEventsParamsType,
  options?: QueryOptions<AdminPostalWebhookEventsResponse>
) => {
  const { data, ...rest } = useQuery({
    queryKey: postalWebhookEventsQueryKeys.list(query),
    queryFn: () =>
      sdk.client.fetch<AdminPostalWebhookEventsResponse>(
        "/admin/postal/webhooks",
        { query }
      ),
    ...options,
  })

  return { ...data, ...rest }
}

export const usePostalMessage = (
  id: string,
  options?: QueryOptions<AdminPostalMessageResponse>
) => {
  const { data, ...rest } = useQuery({
    queryKey: postalMessagesQueryKeys.detail(id),
    queryFn: () =>
      sdk.client.fetch<AdminPostalMessageResponse>(
        `/admin/postal/messages/${encodeURIComponent(id)}`
      ),
    ...options,
  })

  return { ...data, ...rest }
}

export const useSendPostalTestEmail = (
  options?: UseMutationOptions<
    AdminPostalSendTestResponse,
    FetchError,
    PostalSendTestBody
  >
) => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (body: PostalSendTestBody) =>
      sdk.client.fetch<AdminPostalSendTestResponse>("/admin/postal/send-test", {
        method: "POST",
        body,
      }),
    ...options,
    onSuccess: async (data, variables, onMutateResult, context) => {
      await queryClient.invalidateQueries({
        queryKey: postalNotificationsQueryKeys.lists(),
      })
      await options?.onSuccess?.(data, variables, onMutateResult, context)
    },
  })
}
