import { useTranslation } from "react-i18next"

type PostalBreadcrumbProps = {
  page: "settings" | "activity"
}

// Breadcrumb handles cannot call hooks themselves, so they render this.
export const PostalBreadcrumb = ({ page }: PostalBreadcrumbProps) => {
  const { t } = useTranslation("postal")

  return <>{page === "settings" ? t("nav.settings") : t("nav.activity")}</>
}
