import { MedusaError } from "@medusajs/framework/utils"

/**
 * Postal's per-recipient message id, the numeric `external_id` API sends
 * store. The single parser for the provider lookups and the admin route.
 */
export const parsePostalMessageId = (value: unknown): number => {
  const raw = typeof value === "number" ? String(value) : String(value ?? "").trim()

  if (!/^(0|[1-9]\d{0,14})$/.test(raw)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Postal message lookup requires the numeric per-recipient message id stored by API sends"
    )
  }

  return Number(raw)
}
