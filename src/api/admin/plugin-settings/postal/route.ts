import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { savePostalSettingsWorkflow } from "../../../../workflows/save-postal-settings"
import {
  POSTAL_SETTINGS_ID,
  getEffectivePostalSettings,
  toPublicPostalSettings,
  type PostalSettingRow,
} from "../../../../modules/postal/settings"
import type { AdminPostalSettingsResponse } from "../../../../lib/postal-admin-api"
import { resolvePostalProvider } from "../../../../providers/postal/resolve-provider"
import type { PostalSettingsBody } from "./validators"

export type { AdminPostalSettingsResponse }

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<AdminPostalSettingsResponse>
) {
  // Medusa constructs providers lazily, and the Postal provider acknowledges
  // the boot settings when it is constructed. Resolving it here and waiting
  // for that acknowledgment keeps the first read after a restart from showing
  // a stale restart notice. An unresolvable provider is reported by the
  // health route (invariant 18), so it does not fail this read.
  try {
    await resolvePostalProvider(req.scope).bootAcknowledgment
  } catch {
    // Reported by /admin/postal/health.
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: rows } = await query.graph({
    entity: "postal_setting",
    fields: [
      "id",
      "auth_type",
      "from_address",
      "base_url",
      "test_to",
      "pending_restart",
    ],
    filters: {
      id: POSTAL_SETTINGS_ID,
    },
  })
  const row = rows[0] as PostalSettingRow | undefined

  res.json({
    settings: {
      ...toPublicPostalSettings(getEffectivePostalSettings(row)),
      pending_restart: Boolean(row?.pending_restart),
    },
  })
}

export async function POST(
  req: AuthenticatedMedusaRequest<PostalSettingsBody>,
  res: MedusaResponse<AdminPostalSettingsResponse>
) {
  const { result } = await savePostalSettingsWorkflow(req.scope).run({
    input: req.validatedBody,
  })

  res.json({
    settings: {
      ...toPublicPostalSettings(result.settings),
      // Every accepted save needs a restart to reach the provider.
      pending_restart: true,
    },
  })
}
