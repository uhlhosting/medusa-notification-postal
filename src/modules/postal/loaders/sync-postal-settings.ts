import { asValue } from "@medusajs/framework/awilix"
import type {
  Logger,
  LoaderOptions,
  ModulesSdkTypes,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { POSTAL_SETTINGS_ID } from "../constants"
import type {
  PostalBootSettings,
  PostalBootSettingsState,
  PostalSettingRow,
} from "../types"

// Registration name of the data service Medusa generates for the
// `postal_setting` model inside this module's local container.
export const POSTAL_SETTING_DATA_SERVICE = "postalSettingService"

type PostalSettingDataService = Pick<
  ModulesSdkTypes.IMedusaInternalService<PostalSettingRow>,
  "list"
>

/**
 * Captures the non-secret settings once per boot as a frozen snapshot in the
 * module-local container, where the module service reads it. The provider
 * applies the snapshot and acknowledges the pending restart for exactly this
 * revision. Nothing is written here and the environment is never touched.
 *
 * A module loader is handed the module's LOCAL container, and the module
 * service is registered in the outer container only after every loader has
 * run, so the module key cannot be resolved here. The generated data service
 * for the model is registered in the local container before custom loaders run
 * and is used instead.
 *
 * Errors are caught and logged with their cause: an uncaught loader error makes
 * Medusa register the module as undefined, taking every Postal route down.
 * Persisted provider configuration is blocked instead.
 */
const syncPostalSettingsLoader = async ({ container }: LoaderOptions) => {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  let snapshot: PostalBootSettingsState

  try {
    const dataService = container.resolve<PostalSettingDataService>(
      POSTAL_SETTING_DATA_SERVICE
    )
    const [row] = await dataService.list({ id: POSTAL_SETTINGS_ID }, { take: 1 })

    snapshot = row
      ? Object.freeze<PostalBootSettings>({
          id: row.id,
          auth_type: row.auth_type,
          from_address: row.from_address,
          base_url: row.base_url,
          test_to: row.test_to,
          revision: row.revision,
        })
      : null
  } catch (error) {
    snapshot = Object.freeze({ unavailable: true as const })
    logger.warn(
      `[postal] Settings unavailable during boot; persisted provider configuration is blocked: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  container.register({ postalBootSettings: asValue(snapshot) })
}

export default syncPostalSettingsLoader
