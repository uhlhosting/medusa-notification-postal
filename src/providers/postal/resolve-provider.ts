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

const warn = (scope: ProviderScope, message: string) => {
  const logger = scope.resolve(ContainerRegistrationKeys.LOGGER, {
    allowUnregistered: true,
  }) as Pick<Logger, "warn"> | undefined
  logger?.warn(`[postal] ${message}`)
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
    warn(scope, message)

    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, message)
  }

  let service: PostalNotificationService | undefined

  try {
    service = retrieveProviderRegistration.call(registry, POSTAL_PROVIDER_ID) as
      | PostalNotificationService
      | undefined
  } catch {
    // The registry throws a plain Error when no provider is registered under
    // the id, or when the provider failed to construct (e.g. a saved base_url
    // the operator did not approve). It logs the cause itself, so only a fixed
    // message is added here and the registry error is never echoed.
    warn(scope, "Postal notification provider could not be resolved from the Notification module")
    service = undefined
  }

  if (!service) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Postal notification provider is not loaded"
    )
  }

  return service
}
