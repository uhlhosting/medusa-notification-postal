import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"

const normalizeRecipients = (value: string | string[]): string[] =>
  (Array.isArray(value) ? value : [value])
    .map((entry) => entry.trim())
    .filter(Boolean)

export type ValidatePostalTestRecipientStepInput = {
  to?: string | string[] | null
  test_to?: string | null
  from?: string | null
}

/**
 * The test recipients: the requested ones, else the configured test
 * recipient, else the sender. Always a non-empty list.
 */
export const resolvePostalTestRecipients = (
  input: ValidatePostalTestRecipientStepInput
): string[] => {
  const requested = input.to ? normalizeRecipients(input.to) : []
  if (requested.length) {
    return requested
  }

  const fallback = normalizeRecipients(input.test_to || input.from || "")
  if (!fallback.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Missing recipient. Provide `to` or set POSTAL_TEST_TO/POSTAL_FROM."
    )
  }

  return fallback
}

export const validateTestRecipientStep = createStep(
  "validate-test-recipient",
  (input: ValidatePostalTestRecipientStepInput) =>
    new StepResponse(resolvePostalTestRecipients(input))
)
