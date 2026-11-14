import { PaperPlane } from "@medusajs/icons"
import {
  Badge,
  Button,
  Code,
  CodeBlock,
  Heading,
  Tabs,
  Text,
} from "@medusajs/ui"
import { RouteDrawer, SectionRow } from "@medusajs/dashboard/components"
import { Fragment, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import {
  getPostalTemplateExample,
  getPostalTemplatePreview,
  type PostalTemplateName,
} from "../../../lib/postal-template-examples"
import {
  POSTAL_NOTIFICATION_FIELDS,
  POSTAL_TEMPLATE_REFERENCE,
} from "../../lib/template-reference"

type TemplatePreviewProps = {
  template: PostalTemplateName
}

const FieldList = ({ fields }: { fields: readonly (readonly string[])[] }) => {
  const { t } = useTranslation("postal")

  return (
    <div className="flex flex-wrap items-center gap-1">
      {fields.map((alternatives) => (
        <div key={alternatives.join("|")} className="flex items-center gap-x-1">
          {alternatives.map((field, index) => (
            <Fragment key={field}>
              {index > 0 && (
                <Text size="small" leading="compact" className="text-ui-fg-subtle">
                  {t("templates.or")}
                </Text>
              )}
              <Code>{field}</Code>
            </Fragment>
          ))}
        </div>
      ))}
    </div>
  )
}

export const TemplatePreview = ({ template }: TemplatePreviewProps) => {
  const { t } = useTranslation("postal")
  const reference = POSTAL_TEMPLATE_REFERENCE[template]
  const preview = useMemo(() => getPostalTemplatePreview(template), [template])
  const label = t(`templates.items.${template}.label`)

  // The example is a notification as a caller passes it to Medusa's
  // Notification module. It reads as a payload contract, not as someone's
  // saved values: the operator-specific fields are left blank.
  const exampleJson = useMemo(() => {
    const example = getPostalTemplateExample(template)

    return JSON.stringify(
      {
        to: "",
        channel: "email",
        template,
        trigger_type: example.trigger_type,
        content: {
          subject: example.subject,
          html: example.html,
          text: example.text,
        },
        provider_data: {
          from_name: "",
          reply_to: "",
          cc: [],
          bcc: [],
          headers: {},
          custom_args: {},
        },
      },
      null,
      2
    )
  }, [template])

  const sourceSnippets = [
    { label: t("template.fields.subject"), language: "text", code: preview.subject },
    ...(preview.html.trim()
      ? [{ label: t("sendTest.fields.html"), language: "html", code: preview.html }]
      : []),
    ...(preview.text.trim()
      ? [{ label: t("sendTest.fields.text"), language: "text", code: preview.text }]
      : []),
  ]

  return (
    <>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>{label}</Heading>
        </RouteDrawer.Title>
        <RouteDrawer.Description className="text-ui-fg-subtle">
          {t(`templates.items.${template}.purpose`)}
        </RouteDrawer.Description>
      </RouteDrawer.Header>
      <RouteDrawer.Body className="flex flex-1 flex-col overflow-y-auto p-0">
        <div className="divide-y">
          <SectionRow
            title={t("templates.columns.event")}
            value={
              reference.events.length ? (
                <div className="flex flex-wrap gap-1">
                  {reference.events.map((event) => (
                    <Code key={event}>{event}</Code>
                  ))}
                </div>
              ) : (
                t("templates.anyEvent")
              )
            }
          />
          <SectionRow
            title={t("templates.columns.audience")}
            value={
              <Badge size="2xsmall">
                {t(`templates.audience.${reference.audience}`)}
              </Badge>
            }
          />
          <SectionRow
            title={t("templates.columns.source")}
            value={t(`templates.source.${reference.source}`)}
          />
          <SectionRow
            title={t("template.fields.inputs")}
            value={t(`templates.items.${template}.inputs`)}
          />
          <SectionRow
            title={t("template.fields.required")}
            value={<FieldList fields={POSTAL_NOTIFICATION_FIELDS.required} />}
          />
          <SectionRow
            title={t("template.fields.optional")}
            value={<FieldList fields={POSTAL_NOTIFICATION_FIELDS.optional} />}
          />
          <div className="px-6 py-4">
            <Tabs defaultValue="rendered">
              <Tabs.List>
                <Tabs.Trigger value="rendered">
                  {t("template.tabs.rendered")}
                </Tabs.Trigger>
                <Tabs.Trigger value="source">
                  {t("template.tabs.source")}
                </Tabs.Trigger>
                <Tabs.Trigger value="example">
                  {t("template.tabs.example")}
                </Tabs.Trigger>
              </Tabs.List>
              <Tabs.Content value="rendered" className="flex flex-col gap-y-2 pt-4">
                {preview.html.trim() ? (
                  <>
                    {/* E-mail HTML targets a light canvas, so the frame stays
                        white in dark mode on purpose (AGENTS.md invariant 25);
                        the empty sandbox blocks scripts. */}
                    <div className="overflow-hidden rounded-lg bg-white shadow-borders-base">
                      <iframe
                        title={t("template.renderedTitle", { template: label })}
                        srcDoc={preview.html}
                        sandbox=""
                        className="h-[480px] w-full"
                      />
                    </div>
                    <Text size="small" leading="compact" className="text-ui-fg-muted">
                      {t("template.sandboxHint")}
                    </Text>
                  </>
                ) : (
                  <Text size="small" leading="compact" className="text-ui-fg-subtle">
                    {t("template.noHtml")}
                  </Text>
                )}
              </Tabs.Content>
              <Tabs.Content value="source" className="pt-4">
                <CodeBlock snippets={sourceSnippets}>
                  <CodeBlock.Header />
                  <CodeBlock.Body className="max-h-[420px] overflow-auto" />
                </CodeBlock>
              </Tabs.Content>
              <Tabs.Content value="example" className="pt-4">
                <CodeBlock
                  snippets={[
                    {
                      label: t("template.tabs.example"),
                      language: "json",
                      code: exampleJson,
                    },
                  ]}
                >
                  <CodeBlock.Header />
                  <CodeBlock.Body className="max-h-[420px] overflow-auto" />
                </CodeBlock>
              </Tabs.Content>
            </Tabs>
          </div>
        </div>
      </RouteDrawer.Body>
      <RouteDrawer.Footer>
        <div className="flex items-center justify-end gap-x-2">
          <RouteDrawer.Close asChild>
            <Button size="small" variant="secondary" type="button">
              {t("actions.close")}
            </Button>
          </RouteDrawer.Close>
          {template !== "default" && (
            <Button size="small" asChild>
              <Link to={`/settings/postal/send-test/${template}`}>
                <PaperPlane />
                {t("settings.actions.sendTest")}
              </Link>
            </Button>
          )}
        </div>
      </RouteDrawer.Footer>
    </>
  )
}
