// Postal's per-recipient message id is numeric; the message route rejects
// anything else (src/providers/postal/message-id.ts holds the same rule). An
// `external_id` that is not one (an RFC Message-ID header) cannot be inspected.
export const toPostalMessageId = (value?: string | number | null) => {
  const id = String(value ?? "").trim()

  return /^(0|[1-9]\d{0,14})$/.test(id) ? id : null
}

// Postal reports times as float seconds since the epoch.
export const fromEpochSeconds = (value?: number | null) =>
  typeof value === "number" && Number.isFinite(value)
    ? new Date(value * 1000)
    : null
