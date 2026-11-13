import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import type { PostalNotificationService } from "../../../../providers/postal/services/postal"
import { resolvePostalProvider } from "../../../../providers/postal/resolve-provider"

export type AdminPostalHealthResponse = {
  health:
    | { status: "ok"; auth_type: string; mode: string }
    | { status: "unavailable" }
}

// Reports whether the Postal provider is registered with the Notification
// module, not whether the Postal server is reachable (invariant 18).
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<AdminPostalHealthResponse>
) => {
  let service: PostalNotificationService

  try {
    service = resolvePostalProvider(req.scope)
  } catch (error) {
    // Only "provider not loaded / unsupported registry" means unavailable;
    // anything else is a real failure for the error handler.
    if (
      error instanceof MedusaError &&
      error.type === MedusaError.Types.UNEXPECTED_STATE
    ) {
      res.status(503).json({ health: { status: "unavailable" } })
      return
    }

    throw error
  }

  const { auth_type, mode } = service.getHealthSnapshot()

  res.json({ health: { status: "ok", auth_type, mode } })
}
