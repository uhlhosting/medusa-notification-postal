import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { sendPostalTestWorkflow } from "../../src/workflows/send-postal-test"
import { savePostalSettingsWorkflow } from "../../src/workflows/save-postal-settings"

jest.setTimeout(120_000)

const postalAccepted = () =>
  new Response(
    JSON.stringify({
      status: "success",
      data: { message_id: "isolated-message", messages: { "a@example.invalid": { id: 4242 } } },
    }),
    { status: 200 }
  )

medusaIntegrationTestRunner({
  dbName: "postal_http_workflows",
  testSuite: ({ getContainer }) => {
    let fetchSpy: jest.SpyInstance

    // The runner resets the database between tests, so every test starts
    // from environment-only settings.
    beforeEach(() => {
      process.env.POSTAL_FROM = "operator@example.invalid"
      process.env.POSTAL_BASE_URL = "http://postal.internal.invalid"
      process.env.POSTAL_API_KEY = "isolated-test-api-key"
      fetchSpy = jest
        .spyOn(globalThis, "fetch")
        .mockImplementation(async () => postalAccepted())
    })

    afterEach(() => {
      fetchSpy.mockRestore()
      delete process.env.POSTAL_FROM
      delete process.env.POSTAL_BASE_URL
      delete process.env.POSTAL_API_KEY
    })

    const listByRun = (runId: string) =>
      (getContainer().resolve(Modules.NOTIFICATION) as any).listNotifications(
        { trigger_type: "postal.admin.test_send" },
        { select: ["id", "to", "template", "trigger_type", "idempotency_key", "data", "status", "provider_data"] }
      ).then((rows: any[]) => rows.filter((row) => row.provider_data?.workflow_run_id === runId))

    it("reads saved settings through Query and records a native, keyed notification", async () => {
      await savePostalSettingsWorkflow(getContainer()).run({
        input: { test_to: "a@example.invalid" },
      })

      const { result } = await sendPostalTestWorkflow(getContainer()).run({
        input: { run_id: "postaltest_int_1", html: "<p>Only html</p>" },
        context: { transactionId: "postaltest_int_1" },
      })

      expect(result.delivery.to).toEqual(["a@example.invalid"])
      expect(result.deduplicated).toBe(false)
      expect(result.settings.api_key).toBe("")
      const [row] = await listByRun("postaltest_int_1")
      expect(row).toMatchObject({
        to: "a@example.invalid",
        template: "postal-admin-test",
        trigger_type: "postal.admin.test_send",
        idempotency_key: "postal:postaltest_int_1:postal-admin-test:a@example.invalid",
        status: "success",
        data: null,
      })
      // Medusa does not persist notification content, so the html-only test is
      // checked on the request Postal received: the plain part is derived from
      // that html, never taken from the template example's text.
      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const sent = JSON.parse(String(fetchSpy.mock.calls[0][1].body))
      expect(sent.html_body).toBe("<p>Only html</p>")
      expect(sent.plain_body).toBe("Only html")
      expect(result.notifications[0]).toMatchObject({ id: row.id, status: "success" })
    })

    it("does not send twice for the same run id", async () => {
      const run = () =>
        sendPostalTestWorkflow(getContainer()).run({
          input: { run_id: "postaltest_int_2", to: "a@example.invalid" },
        })

      await run()
      const { result } = await run()

      expect(result.deduplicated).toBe(true)
      expect(await listByRun("postaltest_int_2")).toHaveLength(1)
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    })

    it("rejects an unknown template as invalid data without sending", async () => {
      await expect(
        sendPostalTestWorkflow(getContainer()).run({
          input: { run_id: "postaltest_int_3", to: "a@example.invalid", template: "nope" as never },
        })
      ).rejects.toMatchObject({ type: "invalid_data", message: "Unknown Postal template: nope" })
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  },
})
