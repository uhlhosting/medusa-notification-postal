import { zodResolver } from "@hookform/resolvers/zod"
import {
  Button,
  Heading,
  Input,
  Select,
  Tabs,
  Text,
  Textarea,
  toast,
  usePrompt,
} from "@medusajs/ui"
import {
  Form,
  KeyboundForm,
  RouteFocusModal,
  useRouteModal,
} from "@medusajs/dashboard/components"
import { useMemo, useState } from "react"
import { useForm, type FieldErrors } from "react-hook-form"
import { useTranslation } from "react-i18next"
import type { AdminPostalSettingsResponse } from "../../../lib/postal-admin-api"
import {
  getPostalTemplateExample,
  type PostalTemplateName,
} from "../../../lib/postal-template-examples"
import { useSendPostalTestEmail } from "../../hooks/api/postal"
import {
  SEND_TEST_MESSAGE_FIELDS,
  createPostalSendTestFormSchema,
  getDefaultTestRecipient,
  getEmptySendTestValues,
  toPostalSendTestPayload,
  type PostalSendTestFormValues,
} from "../../lib/send-test-form"
import { getSendablePostalTemplates } from "../../lib/template-reference"

type SendTestFormProps = {
  settings: AdminPostalSettingsResponse["settings"]
  initialTemplate: PostalTemplateName
}

type Tab = "message" | "advanced"

const CONTENT_FIELDS = ["subject", "text", "html"] as const

export const SendTestForm = ({ settings, initialTemplate }: SendTestFormProps) => {
  const { t } = useTranslation("postal")
  const { handleSuccess } = useRouteModal()
  const prompt = usePrompt()
  const [tab, setTab] = useState<Tab>("message")

  const templates = useMemo(
    () =>
      getSendablePostalTemplates() as [PostalTemplateName, ...PostalTemplateName[]],
    []
  )
  const defaultRecipient = getDefaultTestRecipient(settings)

  const schema = useMemo(
    () =>
      createPostalSendTestFormSchema(
        {
          email: t("formErrors.email"),
          emailList: t("formErrors.emailList"),
          jsonObject: t("formErrors.jsonObject"),
          headers: t("formErrors.headers"),
          recipientRequired: t("formErrors.recipientRequired"),
          tooLong: t("formErrors.tooLong"),
        },
        { templates, hasDefaultRecipient: Boolean(defaultRecipient) }
      ),
    [t, templates, defaultRecipient]
  )

  const form = useForm<PostalSendTestFormValues>({
    defaultValues: getEmptySendTestValues(initialTemplate),
    resolver: zodResolver(schema),
  })

  const { mutateAsync, isPending } = useSendPostalTestEmail()

  const hasContent = () =>
    CONTENT_FIELDS.some((field) => form.getValues(field).trim() !== "")

  const setContent = (content: Record<(typeof CONTENT_FIELDS)[number], string>) => {
    for (const field of CONTENT_FIELDS) {
      form.setValue(field, content[field], {
        shouldDirty: true,
        shouldValidate: form.formState.isSubmitted,
      })
    }
  }

  // Content typed for one template must not be sent with another (it would
  // silently mix the operator's subject with the other template's body).
  const changeTemplate = async (template: PostalTemplateName) => {
    if (template === form.getValues("template")) {
      return
    }

    if (hasContent()) {
      const confirmed = await prompt({
        title: t("general.areYouSure"),
        description: t("sendTest.prompt.changeTemplate"),
        confirmText: t("sendTest.prompt.changeTemplateConfirm"),
        cancelText: t("actions.cancel"),
        variant: "confirmation",
      })

      if (!confirmed) {
        return
      }
    }

    form.setValue("template", template, { shouldDirty: true })
    setContent({ subject: "", text: "", html: "" })
  }

  const loadExample = async () => {
    if (hasContent()) {
      const confirmed = await prompt({
        title: t("general.areYouSure"),
        description: t("sendTest.prompt.loadExample"),
        confirmText: t("sendTest.prompt.loadExampleConfirm"),
        cancelText: t("actions.cancel"),
        variant: "confirmation",
      })

      if (!confirmed) {
        return
      }
    }

    const example = getPostalTemplateExample(form.getValues("template"))
    setContent({
      subject: example.subject,
      text: example.text,
      html: example.html,
    })
  }

  // Show the tab that holds the first invalid field.
  const onInvalid = (errors: FieldErrors<PostalSendTestFormValues>) => {
    const onMessageTab = SEND_TEST_MESSAGE_FIELDS.some((field) => errors[field])
    setTab(onMessageTab ? "message" : "advanced")
  }

  const handleSubmit = form.handleSubmit(async (values) => {
    await mutateAsync(toPostalSendTestPayload(values), {
      onSuccess: ({ delivery, transaction_id }) => {
        toast.success(t("sendTest.toast", { to: delivery.to.join(", ") }), {
          description: t("sendTest.toastExecution", { id: transaction_id }),
        })
        handleSuccess()
      },
      onError: (error) => {
        toast.error(error.message)
      },
    })
  }, onInvalid)

  const textField = (
    name: Exclude<keyof PostalSendTestFormValues, "template">,
    label: string,
    options: {
      hint?: string
      placeholder?: string
      type?: string
      optional?: boolean
    } = {}
  ) => (
    <Form.Field
      control={form.control}
      name={name}
      render={({ field }) => (
        <Form.Item>
          <Form.Label optional={options.optional ?? true}>{label}</Form.Label>
          <Form.Control>
            <Input
              {...field}
              type={options.type}
              placeholder={options.placeholder}
              autoComplete="off"
            />
          </Form.Control>
          {options.hint && <Form.Hint>{options.hint}</Form.Hint>}
          <Form.ErrorMessage />
        </Form.Item>
      )}
    />
  )

  const textareaField = (
    name: "text" | "html" | "headers" | "custom_args",
    label: string,
    options: { hint?: string; placeholder?: string; rows?: number } = {}
  ) => (
    <Form.Field
      control={form.control}
      name={name}
      render={({ field }) => (
        <Form.Item>
          <Form.Label optional>{label}</Form.Label>
          <Form.Control>
            <Textarea
              {...field}
              rows={options.rows ?? 4}
              placeholder={options.placeholder}
              className="font-mono"
            />
          </Form.Control>
          {options.hint && <Form.Hint>{options.hint}</Form.Hint>}
          <Form.ErrorMessage />
        </Form.Item>
      )}
    />
  )

  return (
    <RouteFocusModal.Form form={form}>
      <KeyboundForm
        onSubmit={handleSubmit}
        className="flex size-full flex-col overflow-hidden"
      >
        <RouteFocusModal.Header />
        <RouteFocusModal.Body className="flex flex-1 justify-center overflow-auto px-6 py-16">
          <div className="flex w-full max-w-[720px] flex-col gap-y-8">
            <div className="flex flex-col gap-y-1">
              <RouteFocusModal.Title asChild>
                <Heading>{t("sendTest.title")}</Heading>
              </RouteFocusModal.Title>
              <RouteFocusModal.Description asChild>
                <Text size="small" className="text-ui-fg-subtle">
                  {t("sendTest.description")}
                </Text>
              </RouteFocusModal.Description>
            </div>
            <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
              <Tabs.List>
                <Tabs.Trigger value="message">
                  {t("sendTest.tabs.message")}
                </Tabs.Trigger>
                <Tabs.Trigger value="advanced">
                  {t("sendTest.tabs.advanced")}
                </Tabs.Trigger>
              </Tabs.List>
              <Tabs.Content value="message" className="flex flex-col gap-y-6 pt-6">
                <div className="grid gap-4 md:grid-cols-2">
                  <Form.Field
                    control={form.control}
                    name="template"
                    render={({ field: { value, ref } }) => (
                      <Form.Item>
                        <Form.Label>{t("sendTest.fields.template")}</Form.Label>
                        <Form.Control>
                          <Select
                            value={value}
                            onValueChange={(next) =>
                              changeTemplate(next as PostalTemplateName)
                            }
                          >
                            <Select.Trigger ref={ref}>
                              <Select.Value />
                            </Select.Trigger>
                            <Select.Content>
                              {templates.map((template) => (
                                <Select.Item key={template} value={template}>
                                  {t(`templates.items.${template}.label`)}
                                </Select.Item>
                              ))}
                            </Select.Content>
                          </Select>
                        </Form.Control>
                        <Form.Hint>{t("sendTest.hints.template")}</Form.Hint>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )}
                  />
                  {textField("to", t("sendTest.fields.to"), {
                    optional: Boolean(defaultRecipient),
                    placeholder: defaultRecipient ?? "recipient@example.com",
                    hint: defaultRecipient
                      ? t("sendTest.hints.toWithDefault", {
                          recipient: defaultRecipient,
                        })
                      : t("sendTest.hints.toWithoutDefault"),
                  })}
                </div>
                {textField("subject", t("sendTest.fields.subject"), {
                  hint: t("sendTest.hints.subject"),
                })}
                {textareaField("text", t("sendTest.fields.text"), {
                  rows: 6,
                  hint: t("sendTest.hints.body"),
                })}
                {textareaField("html", t("sendTest.fields.html"), { rows: 10 })}
              </Tabs.Content>
              <Tabs.Content value="advanced" className="flex flex-col gap-y-6 pt-6">
                <div className="grid gap-4 md:grid-cols-2">
                  {textField("from_name", t("sendTest.fields.fromName"))}
                  {textField("reply_to", t("sendTest.fields.replyTo"), {
                    type: "email",
                  })}
                  {textField("cc", t("sendTest.fields.cc"), {
                    hint: t("sendTest.hints.list"),
                  })}
                  {textField("bcc", t("sendTest.fields.bcc"), {
                    hint: t("sendTest.hints.list"),
                  })}
                </div>
                {textareaField("headers", t("sendTest.fields.headers"), {
                  hint: t("sendTest.hints.headers"),
                })}
                {textareaField("custom_args", t("sendTest.fields.customArgs"))}
              </Tabs.Content>
            </Tabs>
          </div>
        </RouteFocusModal.Body>
        <RouteFocusModal.Footer>
          <div className="flex w-full items-center justify-between gap-x-2">
            <Button
              size="small"
              variant="secondary"
              type="button"
              onClick={loadExample}
              disabled={isPending}
            >
              {t("sendTest.loadExample")}
            </Button>
            <div className="flex items-center gap-x-2">
              <RouteFocusModal.Close asChild>
                <Button size="small" variant="secondary" type="button">
                  {t("actions.cancel")}
                </Button>
              </RouteFocusModal.Close>
              <Button size="small" type="submit" isLoading={isPending}>
                {t("sendTest.submit")}
              </Button>
            </div>
          </div>
        </RouteFocusModal.Footer>
      </KeyboundForm>
    </RouteFocusModal.Form>
  )
}
