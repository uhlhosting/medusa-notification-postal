import { MedusaError } from "@medusajs/framework/utils"
import type PostalPluginModuleService from "./service"

// Module registration name used to resolve the Postal plugin module service.
export const POSTAL_PLUGIN_MODULE = "postalPlugin"

// Stable primary key for the single Postal settings row.
export const POSTAL_SETTINGS_ID = "postal"

type PostalModuleScope = {
  resolve: (key: string, options?: { allowUnregistered?: boolean }) => unknown
}

/**
 * The module service, or undefined when the consuming backend has not
 * registered the plugin module. Only callers that are inert by contract when
 * the module is absent (the opt-in retention jobs, invariant 21) use this.
 */
export const resolveOptionalPostalModule = (
  scope: PostalModuleScope
): PostalPluginModuleService | undefined =>
  (scope.resolve(POSTAL_PLUGIN_MODULE, { allowUnregistered: true }) ??
    undefined) as PostalPluginModuleService | undefined

/**
 * The module service for request, workflow and job paths. A missing
 * registration is a deployment error and surfaces as one, never as empty or
 * environment-only data.
 */
export const resolvePostalModule = (
  scope: PostalModuleScope
): PostalPluginModuleService => {
  const service = resolveOptionalPostalModule(scope)

  if (!service) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Postal module is not registered"
    )
  }

  return service
}
