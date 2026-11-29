import { StatusBadge } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

// Secrets are shown as configured or missing only: never a value, mask,
// suffix or length (AGENTS.md invariant 3).
export const SecretStatusBadge = ({ configured }: { configured: boolean }) => {
  const { t } = useTranslation("postal")

  return configured ? (
    <StatusBadge color="green">{t("secret.configured")}</StatusBadge>
  ) : (
    <StatusBadge color="red">{t("secret.missing")}</StatusBadge>
  )
}
