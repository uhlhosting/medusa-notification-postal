import { zodResolver } from "@hookform/resolvers/zod"
import { Button, InlineTip, Input, toast } from "@medusajs/ui"
import {
  Form,
  KeyboundForm,
  RouteDrawer,
  useRouteModal,
} from "@medusajs/dashboard/components"
import { useMemo } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import type { AdminPostalSettingsResponse } from "../../../lib/postal-admin-api"
import { useUpdatePostalSettings } from "../../hooks/api/postal"
import {
  createPostalSettingsFormSchema,
  toPostalSettingsFormValues,
  toPostalSettingsPatch,
  type PostalSettingsFormValues,
} from "../../lib/settings-form"

type EditSettingsFormProps = {
  settings: AdminPostalSettingsResponse["settings"]
}

const FIELDS = [
  {
    name: "from",
    label: "settings.fields.from",
    hint: "edit.hints.from",
    type: "email",
    placeholder: "noreply@example.com",
  },
  {
    name: "base_url",
    label: "settings.fields.baseUrl",
    hint: "edit.hints.baseUrl",
    type: "url",
    placeholder: "https://postal.example.com",
  },
  {
    name: "test_to",
    label: "settings.fields.testTo",
    hint: "edit.hints.testTo",
    type: "email",
    placeholder: "recipient@example.com",
  },
] as const

export const EditSettingsForm = ({ settings }: EditSettingsFormProps) => {
  const { t } = useTranslation("postal")
  const { handleSuccess } = useRouteModal()

  const schema = useMemo(
    () =>
      createPostalSettingsFormSchema({
        email: t("formErrors.email"),
        url: t("formErrors.url"),
        tooLong: t("formErrors.tooLong"),
      }),
    [t]
  )

  const form = useForm<PostalSettingsFormValues>({
    defaultValues: toPostalSettingsFormValues(settings),
    resolver: zodResolver(schema),
  })

  // Read during render: react-hook-form only tracks dirty fields that a
  // component subscribed to through `formState`.
  const { dirtyFields } = form.formState
  const { mutateAsync, isPending } = useUpdatePostalSettings()

  const handleSubmit = form.handleSubmit(async (values) => {
    // Secrets are never part of the body (AGENTS.md invariant 3), and only
    // changed fields are sent (invariant 24).
    const patch = toPostalSettingsPatch(values, dirtyFields)

    if (Object.keys(patch).length === 0) {
      handleSuccess()
      return
    }

    await mutateAsync(patch, {
      onSuccess: () => {
        toast.success(t("edit.toast"))
        handleSuccess()
      },
      onError: (error) => {
        toast.error(error.message)
      },
    })
  })

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm
        onSubmit={handleSubmit}
        className="flex flex-1 flex-col overflow-hidden"
      >
        <RouteDrawer.Body className="flex flex-1 flex-col gap-y-8 overflow-y-auto">
          {FIELDS.map((field) => (
            <Form.Field
              key={field.name}
              control={form.control}
              name={field.name}
              render={({ field: controller }) => (
                <Form.Item>
                  <Form.Label optional>{t(field.label)}</Form.Label>
                  <Form.Control>
                    <Input
                      {...controller}
                      type={field.type}
                      placeholder={field.placeholder}
                      autoComplete="off"
                    />
                  </Form.Control>
                  <Form.Hint>{t(field.hint)}</Form.Hint>
                  <Form.ErrorMessage />
                </Form.Item>
              )}
            />
          ))}
          <InlineTip label={t("edit.secretsTip.label")}>
            {t("edit.secretsTip.body")}
          </InlineTip>
        </RouteDrawer.Body>
        <RouteDrawer.Footer>
          <div className="flex items-center justify-end gap-x-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary" type="button">
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>
            <Button size="small" type="submit" isLoading={isPending}>
              {t("actions.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  )
}
