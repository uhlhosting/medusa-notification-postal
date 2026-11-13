import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import type { PostalNotificationService } from "./services/postal"

export const POSTAL_PROVIDER_ID = "postal"

type ProviderScope = {
  resolve: (key: string, options?: { allowUnregistered?: boolean }) => unknown
}

/**
 * Compatibility shim. The Notification module exposes no public accessor for
 * a registered provider instance, so this reads its provider registry
 * (`notificationProviderService_.retrieveProviderRegistration`, protected in
 * `@medusajs/notification`). Invariant 18 requires the registry path and
 * invariant 13 forbids a second Postal client, so there is no public
 * alternative today. `resolve-provider.test.ts` pins the shape against the
 * installed `@medusajs/notification`, so a Medusa upgrade that changes it
 * fails the suite instead of silently reporting the provider unavailable.
 */
type NotificationModuleWithProviderRegistry = {
  notificationProviderService_?: {
    retrieveProviderRegistration?: unknown
  }
}

export const resolvePostalProvider = (
  scope: ProviderScope
): PostalNotificationService => {
  const notificationModule = scope.resolve(
    Modules.NOTIFICATION
  ) as NotificationModuleWithProviderRegistry | undefined
  const registry = notificationModule?.notificationProviderService_
  const retrieveProviderRegistration = registry?.retrieveProviderRegistration

  if (typeof retrieveProviderRegistration !== "function") {
    const message =
      "The installed Notification module exposes no provider registry; this Medusa version is not supported by the Postal provider lookup"
    const logger = scope.resolve(ContainerRegistrationKeys.LOGGER, {
      allowUnregistered: true,
    }) as Pick<Logger, "warn"> | undefined
    logger?.warn(`[postal] ${message}`)

    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, message)
  }

  const service = retrieveProviderRegistration.call(
    registry,
    POSTAL_PROVIDER_ID
  ) as PostalNotificationService | undefined

  if (!service) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Postal notification provider is not loaded"
    )
  }

  return service
}
