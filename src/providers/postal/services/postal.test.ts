import test from "node:test"
import assert from "node:assert/strict"
import { asValue } from "@medusajs/framework/awilix"
import { createMedusaContainer, MedusaError } from "@medusajs/framework/utils"
import {
  PostalNotificationService,
  resolvePostalSandbox,
  resolveRequestTimeoutMs,
} from "./postal"

const originalFetch = globalThis.fetch
const POSTAL_WEBHOOK_TAG_PREFIX = "uhlhosting.medusa-notification-postal:"
const logger = {
  info: () => undefined,
  error: () => undefined,
  warn: () => undefined,
  debug: () => undefined,
}

const createService = () =>
  new PostalNotificationService(
    { logger },
    {
      from: "ops@example.com",
      base_url: "https://postal.example.com/",
      api_key: "secret",
      auth_type: "smtp-api",
    }
  )

test.beforeEach(() => {
  globalThis.fetch = undefined as never
})

test.after(() => {
  globalThis.fetch = originalFetch
})

test("constructor and option validation reject invalid configuration", () => {
  assert.throws(
    () =>
      new PostalNotificationService(
        { logger },
        {
          from: "ops@example.com",
          base_url: "https://postal.example.com",
          api_key: "secret",
          auth_type: "legacy",
        } as any
      ),
    MedusaError
  )

  assert.throws(
    () =>
      new PostalNotificationService(
        { logger },
        {
          from: "",
          base_url: "https://postal.example.com",
          api_key: "secret",
          auth_type: "smtp-api",
        } as any
      ),
    MedusaError
  )

  assert.throws(
    () =>
      new PostalNotificationService(
        { logger },
        {
          from: "ops@example.com",
          base_url: "",
          api_key: "secret",
          auth_type: "smtp-api",
        } as any
      ),
    MedusaError
  )

  assert.throws(
    () =>
      new PostalNotificationService(
        { logger },
        {
          from: "ops@example.com",
          base_url: "https://postal.example.com",
          api_key: "",
          auth_type: "smtp-api",
        } as any
      ),
    MedusaError
  )

  assert.throws(
    () =>
      PostalNotificationService.validateOptions({
        from: " ",
        base_url: "https://postal.example.com",
        api_key: "secret",
      }),
    MedusaError
  )

  assert.throws(
    () =>
      PostalNotificationService.validateOptions({
        from: "ops@example.com",
        base_url: "https://postal.example.com",
        api_key: " ",
      }),
    MedusaError
  )

  assert.throws(
    () =>
      PostalNotificationService.validateOptions({
        from: "ops@example.com",
        api_key: "secret",
      }),
    MedusaError
  )
})

test("validates options and builds a send payload", async () => {
  assert.doesNotThrow(() =>
    PostalNotificationService.validateOptions({
      from: "ops@example.com",
      base_url: "https://postal.example.com",
      api_key: "secret",
    })
  )

  const service = createService()

  const fetchMock = (async () => ({
    ok: true,
    json: async () => ({
      status: "ok",
      data: {
        message_id: "msg_1",
        messages: {},
      },
    }),
  })) as unknown as typeof fetch

  globalThis.fetch = fetchMock

  const result = await service.send({
    to: [{ email: " user1@example.com " }, "user2@example.com"],
    from: "orders@example.com",
    provider_data: {
      from_name: "Orders Team",
      reply_to: "reply@example.com",
      headers: {
        "X-Trace-Id": " trace-1 ",
        Subject: "drop-me",
        "X-Bad": "line1\nline2",
      },
      custom_args: {
        order_id: "ord_1",
        nested: { ignored: true },
      },
      cc: ["cc@example.com", " "],
      bcc: "bcc@example.com",
    },
    content: {
      subject: "Order confirmation",
      html: "<p>Hello <strong>there</strong></p>",
    },
    template: "order-placed",
    attachments: [
      {
        filename: "invoice.pdf",
        content: "aGVsbG8=",
        content_type: "application/pdf",
      },
    ],
  } as never)

  assert.deepEqual(result, { id: "msg_1" })
})

test("send rejects CR/LF header injection in subject and recipients", async () => {
  const service = createService()

  const fetchMock = (async () => ({
    ok: true,
    json: async () => ({ status: "ok", data: { message_id: "msg_x", messages: {} } }),
  })) as unknown as typeof fetch
  globalThis.fetch = fetchMock

  await assert.rejects(
    () =>
      service.send({
        to: ["user@example.com"],
        from: "orders@example.com",
        content: { subject: "Hello\r\nBcc: victim@example.com", html: "<p>x</p>" },
        template: "order-placed",
      } as never),
    MedusaError
  )

  await assert.rejects(
    () =>
      service.send({
        to: ["user@example.com\r\nBcc: victim@example.com"],
        from: "orders@example.com",
        content: { subject: "Hello", html: "<p>x</p>" },
        template: "order-placed",
      } as never),
    MedusaError
  )
})

test("constructor rejects a non-http(s) base_url", () => {
  assert.throws(
    () =>
      new PostalNotificationService(
        { logger },
        {
          from: "ops@example.com",
          base_url: "ftp://postal.example.com",
          api_key: "secret",
          auth_type: "smtp-api",
        } as any
      ),
    MedusaError
  )
})

test("wraps Postal API failures as Medusa errors", async () => {
  const service = createService()

  globalThis.fetch = (async () => ({
    ok: false,
    status: 500,
    json: async () => ({
      status: "error",
      data: { message: "boom" },
    }),
  })) as unknown as typeof fetch

  await assert.rejects(() => service.getMessageDetails("123"), MedusaError)
})

test("wraps Postal API failures that only expose an error field", async () => {
  const service = createService()

  globalThis.fetch = (async () => ({
    ok: false,
    status: 422,
    json: async () => ({
      status: "error",
      data: { error: "bad payload" },
    }),
  })) as unknown as typeof fetch

  await assert.rejects(
    () => service.getMessageDeliveries("123"),
    /Postal API request failed \(HTTP 422\)/
  )
})

test("wraps Postal API failures that only expose a status string", async () => {
  const service = createService()

  globalThis.fetch = (async () => ({
    ok: false,
    status: 503,
    json: async () => ({
      status: "error",
      data: {},
    }),
  })) as unknown as typeof fetch

  await assert.rejects(
    () => service.getMessageDetails("123"),
    /Postal API request failed \(HTTP 503\)/
  )
})

test("wraps Postal API responses that do not parse cleanly", async () => {
  const service = createService()

  globalThis.fetch = (async () => ({
    ok: true,
    json: async () => {
      throw new Error("invalid json")
    },
  })) as unknown as typeof fetch

  await assert.rejects(
    () => service.getMessageDetails("123"),
    /Postal API request failed/
  )
})

test("send validates notification shape and wraps unexpected fetch errors", async () => {
  const service = createService()

  await assert.rejects(() => service.send(undefined as never), /No notification information provided/)
  await assert.rejects(
    () =>
      service.send({
        to: [],
        provider_data: {},
        template: "default",
      } as never),
    /Postal notification requires at least one recipient/
  )

  globalThis.fetch = (async () => {
    throw new Error("socket closed")
  }) as unknown as typeof fetch

  await assert.rejects(
    () =>
      service.send({
        to: ["user@example.com"],
        content: { subject: "Order confirmation", text: "Thanks for your order" },
        template: "order-placed",
      } as never),
    (error: unknown) =>
      error instanceof MedusaError &&
      /Postal API request failed/.test(error.message)
  )
})

test("send rejects when the sender from address is missing", async () => {
  const service = createService()
  ;(service as any).config_.from = ""

  await assert.rejects(
    () =>
      service.send({
        to: ["user@example.com"],
        content: {
          subject: "Order confirmation",
        },
        template: "order-placed",
      } as never),
    /Postal notification requires a from address/
  )
})

test("send rethrows Postal API Medusa errors and supports empty provider data", async () => {
  const service = createService()

  globalThis.fetch = (async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      status: "error",
      data: { message: "bad request" },
    }),
  })) as unknown as typeof fetch

  await assert.rejects(
    () =>
      service.send({
        to: ["user@example.com"],
        content: {
          subject: "Order confirmation",
          html: "<p>Thanks</p>",
        },
        template: "order-placed",
      } as never),
    (error: unknown) =>
      error instanceof MedusaError &&
      /Postal API request failed \(HTTP 400\)/.test(error.message)
  )
})

test("lookup helpers normalize ids and fetch the expected endpoints", async () => {
  const service = createService()
  const calls: Array<{ url: string; body: any }> = []

  // Postal answers `messages/message` with an object and `messages/deliveries`
  // with an array under `data`.
  globalThis.fetch = (async (url: string, init: any) => {
    calls.push({ url, body: JSON.parse(init.body) })

    return {
      ok: true,
      json: async () => ({
        status: "success",
        data: url.endsWith("/messages/deliveries")
          ? [{ id: 7, status: "SoftFail" }]
          : { message_id: "msg_42" },
      }),
    }
  }) as unknown as typeof fetch

  await assert.rejects(() => service.getMessageDetails("12x"), MedusaError)

  const details = await service.getMessageDetails("42")
  const deliveries = await service.getMessageDeliveries(99)

  assert.deepEqual(details, { message_id: "msg_42" })
  assert.deepEqual(deliveries, [{ id: 7, status: "SoftFail" }])
  assert.equal(calls[0]?.url, "https://postal.example.com/api/v1/messages/message")
  assert.deepEqual(calls[0]?.body, { id: 42, _expansions: ["status", "details"] })
  assert.equal(calls[1]?.url, "https://postal.example.com/api/v1/messages/deliveries")
  assert.deepEqual(calls[1]?.body, { id: 99 })
})

test("an empty delivery list is a valid answer and an object is not", async () => {
  const service = createService()
  let data: unknown = []

  globalThis.fetch = (async () => ({
    ok: true,
    json: async () => ({ status: "success", data }),
  })) as unknown as typeof fetch

  assert.deepEqual(await service.getMessageDeliveries(5), [])

  data = { message_id: "msg_5" }
  await assert.rejects(() => service.getMessageDeliveries(5), MedusaError)

  data = []
  await assert.rejects(() => service.getMessageDetails(5), MedusaError)
})

test("send never reads transport input from data and uses recipient message ids", async () => {
  const service = createService()
  const calls: Array<{ url: string; body: any }> = []

  globalThis.fetch = (async (url: string, init: any) => {
    calls.push({ url, body: JSON.parse(init.body) })

    return {
      ok: true,
      json: async () => ({
        status: "ok",
        data: {
          message_id: "",
          messages: {
            "user@example.com": {
              id: 321,
            },
          },
        },
      }),
    }
  }) as unknown as typeof fetch

  const result = await service.send({
    to: ["user@example.com"],
    // Template variables are stored and shown to Admin users; they must never
    // steer the sender, recipients or headers.
    data: {
      from: "attacker@example.com",
      bcc: "attacker@example.com",
      subject: "Injected subject",
      headers: { "X-Injected": "yes" },
    },
    from: "orders@example.com",
    content: { subject: "Order confirmation", text: "Thanks for your order" },
    provider_data: {
      from_name: "Orders",
      reply_to: "reply@example.com",
      headers: {
        "Reply-To": "reply@example.com",
        "List-Unsubscribe": "<mailto:unsubscribe@example.com>",
        "X-Trace-Id": "trace-2",
      },
      custom_args: {
        order_id: "ord_2",
      },
    },
    template: "order-placed",
  } as never)

  assert.deepEqual(result, { id: "321" })
  assert.equal(calls[0]?.url, "https://postal.example.com/api/v1/send/message")
  assert.equal(calls[0]?.body.to[0], "user@example.com")
  assert.equal(calls[0]?.body.cc, undefined)
  assert.equal(calls[0]?.body.bcc, undefined)
  assert.equal(calls[0]?.body.from, "Orders <orders@example.com>")
  assert.equal(calls[0]?.body.reply_to, "reply@example.com")
  assert.equal(calls[0]?.body.subject, "Order confirmation")
  assert.match(calls[0]?.body.html_body, /<title>Order confirmation<\/title>/)
  assert.match(calls[0]?.body.plain_body, /Thanks for your order/)
  assert.equal(
    calls[0]?.body.tag,
    `${POSTAL_WEBHOOK_TAG_PREFIX}order-placed`
  )
  assert.equal(calls[0]?.body.headers["Reply-To"], "reply@example.com")
  assert.equal(calls[0]?.body.headers["List-Unsubscribe"], "<mailto:unsubscribe@example.com>")
  assert.equal(calls[0]?.body.headers["X-Postal-Custom-Arg-order-id"], "ord_2")
  assert.equal(calls[0]?.body.headers["X-Injected"], undefined)
})

test("send refuses a notification whose content is only in data", async () => {
  const service = createService()
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    throw new Error("unexpected request")
  }) as unknown as typeof fetch

  await assert.rejects(
    service.send({
      to: ["user@example.com"],
      data: { subject: "Order confirmation", text: "Thanks for your order" },
      template: "order-placed",
    } as never),
    /requires content\.subject and content\.html or content\.text/
  )
  assert.equal(calls, 0)
})

test("a plain notification with content only is sent as Medusa passes it", async () => {
  const service = createService()
  const calls: Array<{ body: any }> = []
  globalThis.fetch = okFetch(calls)

  // What createNotifications / sendNotificationsStep hand to the provider for
  // { to, channel, template, content }: no provider_data at all.
  const result = await service.send({
    to: "customer@example.com",
    channel: "email",
    template: "order-placed",
    content: { subject: "Order confirmation", html: "<p>Thanks for your order</p>" },
    data: { order_id: "order_1" },
  } as never)

  assert.deepEqual(result, { id: "msg_rt" })
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0]?.body, {
    to: ["customer@example.com"],
    from: "ops@example.com",
    subject: "Order confirmation",
    html_body: "<p>Thanks for your order</p>",
    plain_body: "Thanks for your order",
    tag: `${POSTAL_WEBHOOK_TAG_PREFIX}order-placed`,
  })
})

test("content left in provider_data is refused with the 3.0.0 migration message", async () => {
  const service = createService()
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    throw new Error("unexpected request")
  }) as unknown as typeof fetch

  const isMigrationError = (fields: string) => (error: unknown) =>
    error instanceof MedusaError &&
    error.type === MedusaError.Types.INVALID_DATA &&
    error.message.includes(`no longer carries ${fields}.`) &&
    /3\.0\.0/.test(error.message) &&
    /'content'/.test(error.message) &&
    /'from'/.test(error.message)

  // The 2.x shape, with nothing in `content`.
  await assert.rejects(
    service.send({
      to: "customer@example.com",
      template: "order-placed",
      provider_data: { subject: "Order confirmation", text: "Thanks" },
    } as never),
    isMigrationError("subject, text")
  )

  // A leftover field is refused even when `content` is complete, so a
  // half-migrated caller finds out instead of sending a different message.
  for (const [field, value] of [
    ["subject", "Old subject"],
    ["html", "<p>Old</p>"],
    ["text", "Old"],
    ["from", "orders@example.com"],
  ]) {
    await assert.rejects(
      service.send({
        to: "customer@example.com",
        template: "order-placed",
        content: { subject: "Order confirmation", text: "Thanks" },
        provider_data: { [field]: value },
      } as never),
      isMigrationError(field)
    )
  }
  assert.equal(calls, 0)
})

test("notification.from wins over the configured sender and must be one plain address", async () => {
  const service = createService()
  const calls: Array<{ body: any }> = []
  globalThis.fetch = okFetch(calls)
  const content = { subject: "S", text: "t" }

  await service.send({ to: "a@example.com", from: " orders@example.com ", content } as never)
  assert.equal(calls[0]?.body.from, "orders@example.com")

  await service.send({
    to: "a@example.com",
    from: "orders@example.com",
    content,
    provider_data: { from_name: "Orders" },
  } as never)
  assert.equal(calls[1]?.body.from, "Orders <orders@example.com>")

  await service.send({ to: "a@example.com", from: null, content } as never)
  assert.equal(calls[2]?.body.from, "ops@example.com")

  for (const from of [
    "Orders <orders@example.com>",
    "a@example.com, b@example.com",
    "orders@example.com\r\nBcc: victim@example.com",
    "not-an-address",
  ]) {
    await assert.rejects(
      service.send({ to: "a@example.com", from, content } as never),
      (error: unknown) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.INVALID_DATA &&
        error.message === "Postal notification 'from' must be a single plain email address"
    )
  }
  assert.equal(calls.length, 3)
})

test("an attachment without a filename or content is INVALID_DATA, never dropped", async () => {
  const service = createService()
  const calls: Array<{ body: any }> = []
  globalThis.fetch = okFetch(calls)
  const base = { to: "a@example.com", content: { subject: "S", text: "t" } }

  for (const attachment of [
    { filename: "", content: "aGVsbG8=" },
    { filename: "invoice.pdf" },
    { content: "aGVsbG8=" },
  ]) {
    await assert.rejects(
      service.send({ ...base, attachments: [attachment] } as never),
      (error: unknown) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.INVALID_DATA &&
        error.message === "Postal notification attachments require a filename and content"
    )
  }
  assert.equal(calls.length, 0)

  // disposition and id have no counterpart in Postal's send/message and are
  // not forwarded; the content type defaults.
  await service.send({
    ...base,
    attachments: [
      { filename: "logo.png", content: "aGVsbG8=", disposition: "inline", id: "logo" },
    ],
  } as never)
  assert.deepEqual(calls[0]?.body.attachments, [
    { name: "logo.png", content_type: "application/octet-stream", data: "aGVsbG8=" },
  ])
})

test("a Postal rejection names Postal's error code and nothing else from the body", async () => {
  const service = createService()
  globalThis.fetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      status: "error",
      data: {
        code: "UnauthenticatedFromAddress",
        message: "The From address orders@example.com is not authorised",
      },
    }),
  })) as unknown as typeof fetch

  await assert.rejects(
    service.send({ to: "a@example.com", content: { subject: "S", text: "t" } } as never),
    (error: unknown) =>
      error instanceof MedusaError &&
      error.message === "Postal API request failed (HTTP 200, UnauthenticatedFromAddress)"
  )

  // A code that is not a plain identifier is not echoed.
  globalThis.fetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({ status: "error", data: { code: "to: victim@example.com" } }),
  })) as unknown as typeof fetch

  await assert.rejects(
    service.send({ to: "a@example.com", content: { subject: "S", text: "t" } } as never),
    (error: unknown) =>
      error instanceof MedusaError &&
      error.message === "Postal API request failed (HTTP 200)"
  )
})

test("send never mails a built-in example when content is missing", async () => {
  const service = createService()
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    throw new Error("unexpected request")
  }) as unknown as typeof fetch

  for (const template of ["password-reset", "order-placed", "unknown-template"]) {
    await assert.rejects(
      service.send({ to: ["customer@example.com"], template } as never),
      (error: unknown) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.INVALID_DATA
    )
  }
  assert.equal(calls, 0)
})

test("send returns no external id when Postal accepts without a message id", async () => {
  const warnings: string[] = []
  const service = new PostalNotificationService(
    { logger: { ...logger, warn: (message: string) => void warnings.push(message) } },
    { from: "ops@example.com", base_url: "https://postal.example.com", api_key: "secret" }
  )
  globalThis.fetch = (async () => ({
    ok: true,
    json: async () => ({ status: "ok", data: { messages: {} } }),
  })) as unknown as typeof fetch

  const result = await service.send({
    to: ["user@example.com"],
    content: { subject: "Order confirmation", text: "Thanks" },
  } as never)

  assert.deepEqual(result, {})
  assert.equal(warnings.length, 1)
  assert.match(warnings[0]!, /without returning a message id/)
})

test("send omits Reply-To when the sender reply_to is invalid", async () => {
  const service = createService()

  globalThis.fetch = (async () => ({
    ok: true,
    json: async () => ({
      status: "ok",
      data: {
        message_id: "msg_2",
        messages: {},
      },
    }),
  })) as unknown as typeof fetch

  const result = await service.send({
    to: ["user@example.com"],
    from: "orders@example.com",
    content: { subject: "Order confirmation", text: "Thanks for your order" },
    provider_data: { reply_to: "bad\r\nreply@example.com" },
    template: "order-placed",
  } as never)

  assert.deepEqual(result, { id: "msg_2" })
})

test("send forwards provider_data headers and sends no attachments field without attachments", async () => {
  const service = createService()
  const calls: Array<{ url: string; body: any }> = []

  globalThis.fetch = (async (url: string, init: any) => {
    calls.push({ url, body: JSON.parse(init.body) })
    return {
      ok: true,
      json: async () => ({
        status: "ok",
        data: {
          message_id: "msg_3",
          messages: {},
        },
      }),
    }
  }) as unknown as typeof fetch

  const result = await service.send({
    to: ["user@example.com"],
    from: "orders@example.com",
    content: { subject: "Order confirmation", text: "Thanks for your order" },
    provider_data: {
      reply_to: "reply@example.com",
      headers: {
        "X-Trace-Id": "trace-3",
      },
      custom_args: {
        order_id: "ord_3",
      },
    },
    template: "order-placed",
  } as never)

  assert.deepEqual(result, { id: "msg_3" })
  assert.equal(calls[0]?.body.headers["X-Trace-Id"], "trace-3")
  assert.equal(calls[0]?.body.attachments, undefined)
})

test("helper methods normalize addresses, attachments, and health snapshots", () => {
  const service = createService()
  const normalizeEmails = (service as any).normalizeEmails.bind(service)
  const normalizeAttachments = (service as any).normalizeAttachments.bind(service)
  const getFirstRecipientMessage = (service as any).getFirstRecipientMessage.bind(service)

  assert.deepEqual(normalizeEmails([" user@example.com ", { email: "ops@example.com" }, "", null]), [
    "user@example.com",
    "ops@example.com",
  ])
  assert.deepEqual(normalizeEmails(undefined), [])
  assert.deepEqual(normalizeAttachments(null), undefined)
  assert.deepEqual(normalizeAttachments([]), undefined)
  assert.throws(
    () => normalizeAttachments([{ filename: "no-content.pdf" }]),
    /attachments require a filename and content/
  )
  assert.deepEqual(
    normalizeAttachments([
      { filename: "invoice.pdf", content: "abc", content_type: "application/pdf" },
    ]),
    [
      {
        name: "invoice.pdf",
        content_type: "application/pdf",
        data: "abc",
      },
    ]
  )
  assert.equal(getFirstRecipientMessage(null), null)
  assert.deepEqual(
    getFirstRecipientMessage({
      "recipient@example.com": { id: "" },
      "ops@example.com": { id: 123, token: "tok_123" },
    }),
    {
      recipient: "ops@example.com",
      id: "123",
      token: "tok_123",
    }
  )
  assert.deepEqual(service.getHealthSnapshot(), {
    auth_type: "smtp-api",
    mode: "api",
  })
})

const captureSend = () => {
  const calls: Array<{ url: string; body: any }> = []

  globalThis.fetch = (async (url: string, init: any) => {
    calls.push({ url, body: JSON.parse(init.body) })
    return {
      ok: true,
      json: async () => ({
        status: "ok",
        data: { message_id: "msg_sandbox", messages: {} },
      }),
    }
  }) as unknown as typeof fetch

  return calls
}

const withEnv = async (
  env: Record<string, string | undefined>,
  run: () => Promise<void>
) => {
  const previous = Object.fromEntries(
    Object.keys(env).map((key) => [key, process.env[key]])
  )

  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  try {
    await run()
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
}

test("sandbox is off unless POSTAL_SANDBOX explicitly turns it on", async () => {
  // NODE_ENV is production in every deployed environment, staging included, so
  // it must not be what decides this either way.
  await withEnv(
    { POSTAL_SANDBOX: undefined, POSTAL_TEST_TO: "sandbox@example.com", NODE_ENV: "development" },
    async () => {
      assert.equal(resolvePostalSandbox("sandbox@example.com").enabled, false)
    }
  )

  await withEnv(
    { POSTAL_SANDBOX: "true", POSTAL_TEST_TO: "sandbox@example.com", NODE_ENV: "production" },
    async () => {
      assert.equal(resolvePostalSandbox("sandbox@example.com").enabled, true)
    }
  )

  for (const flag of ["1", "yes", "on", "TRUE"]) {
    await withEnv({ POSTAL_SANDBOX: flag }, async () => {
      assert.equal(resolvePostalSandbox("sandbox@example.com").enabled, true)
    })
  }

  for (const flag of ["false", "0", "off", "", "maybe"]) {
    await withEnv({ POSTAL_SANDBOX: flag }, async () => {
      assert.equal(resolvePostalSandbox("sandbox@example.com").enabled, false)
    })
  }
})

test("sandbox redirects every recipient and records who they were", async () => {
  const calls = captureSend()

  await withEnv(
    { POSTAL_SANDBOX: "true", POSTAL_TEST_TO: " sandbox@example.com " },
    async () => {
      // The test recipient is resolved when the provider is constructed.
      const service = createService()
      const result = await service.send({
        to: ["customer@example.com", "second@example.com"],
        content: { subject: "Ihre Bestellung", text: "Danke" },
        provider_data: {
          cc: ["cc@example.com"],
          bcc: "bcc@example.com",
          headers: { "X-Trace-Id": "trace-sandbox" },
        },
        template: "order-placed",
      } as never)

      assert.deepEqual(result, { id: "msg_sandbox" })
    }
  )

  const body = calls[0]?.body

  // Nobody outside the sandbox address is written to.
  assert.deepEqual(body.to, ["sandbox@example.com"])
  assert.equal(body.cc, undefined)
  assert.equal(body.bcc, undefined)

  // But who it was for is not lost.
  assert.equal(body.headers["X-Postal-Sandbox"], "true")
  assert.equal(
    body.headers["X-Postal-Sandbox-To"],
    "customer@example.com, second@example.com"
  )
  assert.equal(body.headers["X-Postal-Sandbox-Cc"], "cc@example.com")
  assert.equal(body.headers["X-Postal-Sandbox-Bcc"], "bcc@example.com")
  assert.equal(body.headers["X-Trace-Id"], "trace-sandbox")

  // One inbox receives mail meant for many people, and the subject line is the
  // only part of that a mailbox list shows.
  assert.equal(body.subject, "[sandbox: customer@example.com +3] Ihre Bestellung")
})

test("a caller cannot forge or overwrite the sandbox headers", async () => {
  const calls = captureSend()

  await withEnv(
    { POSTAL_SANDBOX: "true", POSTAL_TEST_TO: "sandbox@example.com" },
    async () => {
      // The test recipient is resolved when the provider is constructed.
      const service = createService()
      await service.send({
        to: ["customer@example.com"],
        content: { subject: "Ihre Bestellung", text: "Danke" },
        provider_data: {
          headers: { "X-Postal-Sandbox-To": "someone-else@example.com" },
          custom_args: { "x-postal-sandbox": "false" },
        },
      } as never)
    }
  )

  assert.equal(
    calls[0]?.body.headers["X-Postal-Sandbox-To"],
    "customer@example.com"
  )
  assert.equal(calls[0]?.body.headers["X-Postal-Sandbox"], "true")
})

test("a caller cannot smuggle sandbox headers in another letter case or with underscores", async () => {
  const calls = captureSend()
  await withEnv({ POSTAL_SANDBOX: "true", POSTAL_TEST_TO: "sandbox@example.com" }, async () => {
    // The test recipient is resolved when the provider is constructed.
    const service = createService()
    await service.send({ to: ["customer@example.com"], content: { subject: "S", text: "T" }, provider_data: { headers: {
      "x-postal-sandbox-to": "someone-else@forged.example", "X-POSTAL-SANDBOX": "false",
      "X-Postal_Sandbox-Cc": "cc@forged.example", "X-Trace-Id": "kept" } } } as never)
  })
  const sandboxNames = Object.keys(calls[0]?.body.headers ?? {}).filter((name) =>
    name.toLowerCase().replace(/_/g, "-").startsWith("x-postal-sandbox"))
  assert.deepEqual(sandboxNames.sort(), ["X-Postal-Sandbox", "X-Postal-Sandbox-To"])
  assert.equal(calls[0]?.body.headers["X-Postal-Sandbox-To"], "customer@example.com")
  assert.equal(calls[0]?.body.headers["X-Trace-Id"], "kept")
})

test("a message outside sandbox mode cannot claim X-Postal-Sandbox", async () => {
  const calls = captureSend()
  await withEnv({ POSTAL_SANDBOX: "false" }, async () => {
    const service = createService()
    await service.send({ to: ["customer@example.com"], content: { subject: "S", text: "T" }, provider_data: { headers: { "x-postal-sandbox": "true" } } } as never)
  })
  assert.equal(calls[0]?.body.headers?.["x-postal-sandbox"], undefined)
})

test("sandbox leaves recipients alone when it is off", async () => {
  const calls = captureSend()

  await withEnv(
    { POSTAL_SANDBOX: "false", POSTAL_TEST_TO: "sandbox@example.com" },
    async () => {
      // The test recipient is resolved when the provider is constructed.
      const service = createService()
      await service.send({
        to: ["customer@example.com"],
        content: { subject: "Ihre Bestellung", text: "Danke" },
      } as never)
    }
  )

  assert.deepEqual(calls[0]?.body.to, ["customer@example.com"])
  assert.equal(calls[0]?.body.subject, "Ihre Bestellung")
  assert.equal(calls[0]?.body.headers?.["X-Postal-Sandbox"], undefined)
})

test("sandbox without a recipient fails closed instead of mailing real recipients", async () => {
  const calls = captureSend()

  await withEnv(
    { POSTAL_SANDBOX: "true", POSTAL_TEST_TO: "" },
    async () => {
      // The test recipient is resolved when the provider is constructed.
      const service = createService()
      await assert.rejects(
        service.send({
          to: ["customer@example.com"],
          content: { subject: "Ihre Bestellung", text: "Danke" },
        } as never),
        /Postal sandbox requires one plain ASCII test recipient/
      )
    }
  )

  assert.equal(calls.length, 0)
})

test("sandbox refuses a recipient that would inject a header", async () => {
  captureSend()

  await withEnv(
    { POSTAL_SANDBOX: "true", POSTAL_TEST_TO: "sandbox@example.com" },
    async () => {
      // The test recipient is resolved when the provider is constructed.
      const service = createService()
      await assert.rejects(
        service.send({
          to: ["victim@example.com\r\nBcc: attacker@example.com"],
          content: { subject: "Ihre Bestellung", text: "Danke" },
        } as never),
        MedusaError
      )
    }
  )
})

const okFetch = (calls: Array<{ body: any }>) =>
  (async (_url: string, init: any) => {
    calls.push({ body: JSON.parse(init.body) })
    return {
      ok: true,
      json: async () => ({
        status: "ok",
        data: { message_id: "msg_rt", messages: {} },
      }),
    }
  }) as unknown as typeof fetch

test("send drops a reply_to that is not one plain address, warns without content, and still sends", async () => {
  const warnings: string[] = []
  const service = new PostalNotificationService(
    {
      logger: {
        info: () => undefined,
        warn: (message: string) => {
          warnings.push(message)
        },
      } as never,
    },
    {
      from: "ops@example.com",
      base_url: "https://postal.example.com",
      api_key: "secret",
      auth_type: "smtp-api",
    }
  )

  const invalid = [
    "Enquirer <enquirer@example.com>",
    "a@example.com, b@example.com",
    "enquirer@example.com\r\nBcc: victim@example.com",
    "énquirer@example.com",
    "not-an-address",
  ]

  for (const reply_to of invalid) {
    const calls: Array<{ body: any }> = []
    globalThis.fetch = okFetch(calls)

    const result = await service.send({
      to: ["staff@example.com"],
      content: { subject: "Website enquiry", text: "body" },
      provider_data: { reply_to },
      template: "website-enquiry",
    } as never)

    assert.deepEqual(result, { id: "msg_rt" })
    assert.equal(calls.length, 1)
    assert.equal(calls[0]?.body.reply_to, undefined)
    assert.equal(calls[0]?.body.headers?.["Reply-To"], undefined)
  }

  assert.equal(warnings.length, invalid.length)
  for (const warning of warnings) {
    assert.match(warning, /reply_to is not a single plain email address and was dropped/)
    assert.doesNotMatch(warning, /@|enquirer|victim|not-an-address/)
  }
})

test("send keeps a valid reply_to and falls back to info logging when the logger has no warn", async () => {
  const infos: string[] = []
  const service = new PostalNotificationService(
    { logger: { info: (message: string) => void infos.push(message) } as never },
    {
      from: "ops@example.com",
      base_url: "https://postal.example.com",
      api_key: "secret",
      auth_type: "smtp-api",
    }
  )
  const calls: Array<{ body: any }> = []
  globalThis.fetch = okFetch(calls)

  await service.send({
    to: ["staff@example.com"],
    content: { subject: "S", text: "t" },
    provider_data: { reply_to: " enquirer@example.com " },
  } as never)
  assert.equal(calls[0]?.body.reply_to, "enquirer@example.com")
  assert.equal(calls[0]?.body.headers["Reply-To"], "enquirer@example.com")

  await service.send({
    to: ["staff@example.com"],
    content: { subject: "S", text: "t" },
    provider_data: { reply_to: "a@example.com;b@example.com" },
  } as never)
  assert.equal(calls[1]?.body.reply_to, undefined)
  assert.equal(
    infos.filter((line) => line.includes("reply_to is not a single plain email address")).length,
    1
  )
})

const createWarningService = (warnings: string[]) =>
  new PostalNotificationService(
    {
      logger: {
        info: () => undefined,
        warn: (message: string) => {
          warnings.push(message)
        },
      } as never,
    },
    {
      from: "ops@example.com",
      base_url: "https://postal.example.com",
      api_key: "secret",
      auth_type: "smtp-api",
    }
  )

const replyToHeaders = (headers: Record<string, string> | undefined) =>
  Object.entries(headers ?? {}).filter(([name]) => name.toLowerCase() === "reply-to")

test("send drops a Reply-To header that is not one plain address, warns without content, and still sends", async () => {
  const warnings: string[] = []
  const service = createWarningService(warnings)
  const invalid = [
    "Enquirer <enquirer@example.com>",
    "enquirer@example.com, attacker@example.com",
    "enquirer@example.com Bcc: victim@example.com",
    "énquirer@example.com",
    "not-an-address",
  ]

  for (const [index, value] of invalid.entries()) {
    const calls: Array<{ body: any }> = []
    globalThis.fetch = okFetch(calls)

    const result = await service.send({
      to: ["staff@example.com"],
      content: { subject: "Website enquiry", text: "body" },
      provider_data: {
        headers: {
          [index % 2 ? "reply-to" : "Reply-To"]: value,
          "X-Contact-Topic": "quote",
        },
      },
      template: "contact-form",
    } as never)

    assert.deepEqual(result, { id: "msg_rt" })
    assert.equal(calls.length, 1)
    assert.deepEqual(replyToHeaders(calls[0]?.body.headers), [])
    assert.equal(calls[0]?.body.reply_to, undefined)
    assert.equal(calls[0]?.body.headers["X-Contact-Topic"], "quote")
  }

  assert.equal(warnings.length, invalid.length)
  for (const warning of warnings) {
    assert.match(warning, /Reply-To header is not a single plain email address and was dropped/)
    assert.doesNotMatch(warning, /@|enquirer|attacker|victim|not-an-address/)
  }
})

test("send keeps one valid Reply-To header, and a valid reply_to replaces any caller Reply-To header", async () => {
  const warnings: string[] = []
  const service = createWarningService(warnings)
  const calls: Array<{ body: any }> = []
  globalThis.fetch = okFetch(calls)

  await service.send({
    to: ["staff@example.com"],
    content: { subject: "S", text: "t" },
    provider_data: { headers: { "Reply-To": " enquirer@example.com " } },
  } as never)
  assert.deepEqual(replyToHeaders(calls[0]?.body.headers), [
    ["Reply-To", "enquirer@example.com"],
  ])
  assert.equal(calls[0]?.body.reply_to, "enquirer@example.com", "reply_to[0]")

  await service.send({
    to: ["staff@example.com"],
    content: { subject: "S", text: "t" },
    provider_data: {
      headers: { "Reply-To": "first@example.com", "reply-to": "second@example.com" },
    },
  } as never)
  assert.deepEqual(replyToHeaders(calls[1]?.body.headers), [
    ["Reply-To", "first@example.com"],
  ])
  assert.equal(calls[1]?.body.reply_to, "first@example.com", "reply_to[1]")

  await service.send({
    to: ["staff@example.com"],
    content: { subject: "S", text: "t" },
    provider_data: {
      reply_to: "enquirer@example.com",
      headers: { "reply-to": "someone.else@example.com, x@example.com" },
    },
  } as never)
  assert.deepEqual(replyToHeaders(calls[2]?.body.headers), [
    ["Reply-To", "enquirer@example.com"],
  ])
  assert.equal(calls[2]?.body.reply_to, "enquirer@example.com")
  assert.deepEqual(warnings, [])
})

test("resolveRequestTimeoutMs prefers the option, then the env, then 10s, clamped to 1-60s", () => {
  const original = process.env.POSTAL_REQUEST_TIMEOUT_MS
  try {
    delete process.env.POSTAL_REQUEST_TIMEOUT_MS
    assert.equal(resolveRequestTimeoutMs(), 10000)
    assert.equal(resolveRequestTimeoutMs(undefined), 10000)
    assert.equal(resolveRequestTimeoutMs(5000), 5000)
    assert.equal(resolveRequestTimeoutMs("7000"), 7000)
    assert.equal(resolveRequestTimeoutMs(10), 1000)
    assert.equal(resolveRequestTimeoutMs(600000), 60000)
    assert.equal(resolveRequestTimeoutMs("abc"), 10000)

    process.env.POSTAL_REQUEST_TIMEOUT_MS = "15000"
    assert.equal(resolveRequestTimeoutMs(), 15000)
    assert.equal(resolveRequestTimeoutMs(""), 15000)
    assert.equal(resolveRequestTimeoutMs(3000), 3000)
  } finally {
    if (original === undefined) {
      delete process.env.POSTAL_REQUEST_TIMEOUT_MS
    } else {
      process.env.POSTAL_REQUEST_TIMEOUT_MS = original
    }
  }
})

test("send arms its abort timer with the request_timeout_ms provider option", async () => {
  const original = process.env.POSTAL_REQUEST_TIMEOUT_MS
  const originalSetTimeout = globalThis.setTimeout
  const delays: number[] = []
  try {
    process.env.POSTAL_REQUEST_TIMEOUT_MS = "20000"
    globalThis.setTimeout = ((handler: () => void, delay?: number) => {
      delays.push(Number(delay))
      return originalSetTimeout(handler, 0x7fffffff)
    }) as typeof setTimeout

    const service = new PostalNotificationService(
      { logger },
      {
        from: "ops@example.com",
        base_url: "https://postal.example.com",
        api_key: "secret",
        auth_type: "smtp-api",
        request_timeout_ms: 4000,
      }
    )
    globalThis.fetch = okFetch([])

    await service.send({
      to: ["user@example.com"],
      content: { subject: "S", text: "t" },
    } as never)

    assert.deepEqual(delays, [4000])
  } finally {
    globalThis.setTimeout = originalSetTimeout
    if (original === undefined) {
      delete process.env.POSTAL_REQUEST_TIMEOUT_MS
    } else {
      process.env.POSTAL_REQUEST_TIMEOUT_MS = original
    }
  }
})

const createServiceFor = (base_url: string) =>
  new PostalNotificationService(
    { logger },
    {
      from: "ops@example.com",
      base_url,
      api_key: "secret",
      auth_type: "smtp-api",
    }
  )

const credentialUrlFixture = new URL("https://postal.example.com")
credentialUrlFixture.username = "synthetic-user"
credentialUrlFixture.password = "synthetic-password"
for (const base_url of [
  credentialUrlFixture.href,
  "https://postal.example.com?key=x",
  "https://postal.example.com#x",
  "https://postal.example.com?",
  "https://postal.example.com#",
  "https://postal.exa\tmple.com",
  "https://postal.example.com/a\nb",
]) {
  test(`boot rejects URL credentials, query, fragment and control characters (${JSON.stringify(base_url)})`, () => {
    assert.throws(() => createServiceFor(base_url), MedusaError)
  })
}

for (const base_url of [
  "https://postal.example.com",
  "http://postal.internal.example",
  "http://203.0.113.10",
  "http://[2606:4700:4700::1111]",
  // Not unique-local or link-local: the first hextet is 0x00fd / 0x0fe8.
  "http://[fd::1]",
  "http://[fe8::1]",
]) {
  test(`fetchPostalApi still reaches a public base_url (${base_url})`, async () => {
    const calls: Array<{ body: any }> = []
    globalThis.fetch = okFetch(calls)

    await createServiceFor(base_url)["fetchPostalApi"]("send/message", {
      subject: "S",
    })

    assert.equal(calls.length, 1)
  })
}

for (const base_url of [
  "http://localhost:5000", "http://service.localhost", "http://127.0.0.1",
  "http://10.0.0.1", "http://172.16.0.1", "http://192.168.1.1",
  "http://169.254.1.1", "http://[::1]", "http://[fd00::1]",
  "http://[fe80::1]", "http://[::ffff:127.0.0.1]",
  "http://localhost..", "http://foo.localhost..",
  "http://[::127.0.0.1]", "http://[::ffff:0:a00:1]", "http://[64:ff9b::a00:1]", "http://[64:ff9b::7f00:1]",
]) {
  test(`fetchPostalApi refuses a local literal destination before fetch (${base_url})`, async () => {
    let calls = 0
    globalThis.fetch = (async () => { calls++; throw new Error("unexpected request") }) as typeof fetch
    await assert.rejects(() => createServiceFor(base_url)["fetchPostalApi"]("send/message", { subject: "S" }), MedusaError)
    assert.equal(calls, 0)
  })
}


test("Postal requests forbid redirects and redact provider errors", async () => {
  globalThis.fetch = (async (_url, init) => {
    assert.equal(init?.redirect, "error")
    return new Response(JSON.stringify({ status: "error", data: { message: "secret-user@example.invalid" } }), { status: 400 })
  }) as typeof fetch
  await assert.rejects(() => createService().getMessageDetails("1"), (error: Error) => !error.message.includes("secret-user") && error.message.includes("HTTP 400"))
})

test("Postal bounds the response body to 1 MiB", async () => {
  globalThis.fetch = (async () => new Response("x".repeat(1024 * 1024 + 1))) as typeof fetch
  await assert.rejects(() => createService().getMessageDetails("1"), /exceeded 1 MiB/)
})

test("Postal deadline includes a stalled response body", async () => {
  let signal: AbortSignal | undefined
  globalThis.fetch = (async (_url, init) => {
    signal = init?.signal as AbortSignal
    return new Response(new ReadableStream({ start(controller) { signal?.addEventListener("abort", () => controller.error(new Error("aborted"))) } }))
  }) as typeof fetch
  const service = new PostalNotificationService({ logger }, { from: "operator@example.invalid", base_url: "http://postal.internal.invalid", api_key: "fixture-key", request_timeout_ms: 1000 })
  const before = Date.now()
  await assert.rejects(() => service.getMessageDetails("1"), /timed out/)
  assert.equal(signal?.aborted, true)
  assert.ok(Date.now() - before < 2000)
})

test("persisted boot sender rejects controls, Unicode and address lists before transport", () => {
  for (const from of ["bad\r\n@example.invalid", "é@example.invalid", "one@example.invalid,two@example.invalid"]) {
    assert.throws(() => new PostalNotificationService({ logger, postalPlugin: { bootSettings: { auth_type: "smtp-api", base_url: "https://postal.example.com", from_address: from } } as never }, { from: "operator@example.invalid", base_url: "https://postal.example.com", api_key: "synthetic" }), /plain ASCII email address/)
  }
})

test("validateOptions enforces the full option contract Medusa checks at provider load", () => {
  const valid = {
    from: "ops@example.com",
    base_url: "https://postal.example.com",
    api_key: "secret",
  }

  assert.doesNotThrow(() => PostalNotificationService.validateOptions(valid))
  assert.doesNotThrow(() =>
    PostalNotificationService.validateOptions({ ...valid, request_timeout_ms: "5000" })
  )
  // localhost is refused per request, never at boot (invariant 11).
  assert.doesNotThrow(() =>
    PostalNotificationService.validateOptions({ ...valid, base_url: "http://localhost:5000" })
  )

  for (const invalid of [
    { auth_type: "legacy" },
    { base_url: "ftp://postal.example.com" },
    { base_url: "https://user:pass@postal.example.com" },
    { base_url: "https://postal.example.com?key=1" },
    { base_url: "https://postal.example.com#x" },
    { base_url: "not a url" },
    { from: "Shop <ops@example.com>" },
    { from: "one@example.com,two@example.com" },
    { from: "ops@example.com\r\nBcc: victim@example.com" },
    { request_timeout_ms: "ten seconds" },
    { request_timeout_ms: { ms: 1000 } },
  ]) {
    assert.throws(
      () => PostalNotificationService.validateOptions({ ...valid, ...invalid }),
      (error: unknown) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.INVALID_DATA
    )
  }
})

// A real Medusa container cradle: reading an unregistered key throws, and
// registrations are visible to own-property checks only (there is no `has`).
const cradle = (registrations: Record<string, unknown>) =>
  createMedusaContainer().register(
    Object.fromEntries(
      Object.entries(registrations).map(([key, value]) => [key, asValue(value)])
    )
  ).cradle

const bootSettings = (overrides: Record<string, unknown> = {}) => ({
  id: "postal",
  auth_type: "smtp-api",
  from_address: "saved@example.com",
  base_url: "https://postal.example.com/",
  test_to: "saved-qa@example.com",
  revision: 2,
  ...overrides,
})

const providerOptions = {
  from: "ops@example.com",
  base_url: "https://postal.example.com",
  api_key: "secret",
}

test("the provider runs on its options alone without the Postal module dependency", async () => {
  const service = new PostalNotificationService(
    cradle({ logger }) as never,
    providerOptions
  )
  const calls = captureSend()

  await service.send({
    to: ["user@example.com"],
    content: { subject: "S", text: "t" },
  } as never)

  assert.equal(calls[0]?.body.from, "ops@example.com")
})

test("the provider applies the boot snapshot and acknowledges it in the background", async () => {
  let acknowledgments = 0
  const service = new PostalNotificationService(
    cradle({
      logger,
      postalPlugin: {
        bootSettings: bootSettings(),
        // Never settles: delivery must not wait on the acknowledgment.
        acknowledgeBootSettings: () => {
          acknowledgments += 1
          return new Promise(() => undefined)
        },
      },
    }) as never,
    providerOptions
  )
  const calls = captureSend()

  await service.send({
    to: ["user@example.com"],
    content: { subject: "S", text: "t" },
  } as never)
  await service.send({
    to: ["user@example.com"],
    content: { subject: "S", text: "t" },
  } as never)

  assert.equal(acknowledgments, 1)
  assert.equal(calls.length, 2)
  assert.equal(calls[0]?.body.from, "saved@example.com")
})

test("a failed acknowledgment is logged with its cause and never fails delivery", async () => {
  const warnings: string[] = []
  const service = new PostalNotificationService(
    cradle({
      logger: { ...logger, warn: (message: string) => void warnings.push(message) },
      postalPlugin: {
        bootSettings: bootSettings(),
        acknowledgeBootSettings: async () => {
          throw new Error("database unavailable")
        },
      },
    }) as never,
    providerOptions
  )
  const calls = captureSend()

  await service.send({
    to: ["user@example.com"],
    content: { subject: "S", text: "t" },
  } as never)

  assert.equal(calls.length, 1)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0]!, /restart acknowledgment failed and remains pending: database unavailable/)
  // The settings route awaits this; a failure settles it to false, never rejects.
  assert.equal(await service.bootAcknowledgment, false)
})

test("a saved destination that differs from the provider base_url blocks the provider", () => {
  assert.throws(
    () =>
      new PostalNotificationService(
        cradle({
          logger,
          postalPlugin: {
            bootSettings: bootSettings({ base_url: "https://other.example.com" }),
            acknowledgeBootSettings: async () => true,
          },
        }) as never,
        providerOptions
      ),
    /must match the operator-approved provider base_url/
  )
})

test("unavailable boot settings block persisted provider configuration", () => {
  assert.throws(
    () =>
      new PostalNotificationService(
        cradle({ logger, postalPlugin: { bootSettings: { unavailable: true } } }) as never,
        providerOptions
      ),
    /persisted settings are unavailable/
  )
})

test("sandbox redirects to the saved test recipient the process booted with", async () => {
  const infos: string[] = []
  await withEnv(
    { POSTAL_SANDBOX: "true", POSTAL_TEST_TO: "env-qa@example.com" },
    async () => {
      const service = new PostalNotificationService(
        cradle({
          logger: { ...logger, info: (message: string) => void infos.push(message) },
          postalPlugin: {
            bootSettings: bootSettings(),
            acknowledgeBootSettings: async () => true,
          },
        }) as never,
        providerOptions
      )
      const calls = captureSend()

      await service.send({
        to: ["customer@example.com"],
        content: { subject: "S", text: "t" },
      } as never)

      assert.deepEqual(calls[0]?.body.to, ["saved-qa@example.com"])
    }
  )

  // Counts only: neither the test recipient nor the customer is logged.
  const sandboxLog = infos.find((message) => message.includes("sandbox"))
  assert.match(sandboxLog ?? "", /redirected 1 recipient\(s\) to the test recipient/)
  assert.doesNotMatch(sandboxLog ?? "", /@/)
})

test("sandbox falls back to POSTAL_TEST_TO when no test recipient is saved", async () => {
  await withEnv(
    { POSTAL_SANDBOX: "true", POSTAL_TEST_TO: "env-qa@example.com" },
    async () => {
      const service = new PostalNotificationService(
        cradle({
          logger,
          postalPlugin: {
            bootSettings: bootSettings({ test_to: "" }),
            acknowledgeBootSettings: async () => true,
          },
        }) as never,
        providerOptions
      )
      const calls = captureSend()

      await service.send({
        to: ["customer@example.com"],
        content: { subject: "S", text: "t" },
      } as never)

      assert.deepEqual(calls[0]?.body.to, ["env-qa@example.com"])
    }
  )
})

test("sandbox fails closed on a malformed test recipient", async () => {
  await withEnv(
    { POSTAL_SANDBOX: "true", POSTAL_TEST_TO: "qa@example.com, other@example.com" },
    async () => {
      const service = createService()
      const calls = captureSend()

      await assert.rejects(
        service.send({
          to: ["customer@example.com"],
          content: { subject: "S", text: "t" },
        } as never),
        /sandbox recipient must be one plain ASCII email address/
      )
      assert.equal(calls.length, 0)
    }
  )
})

test("message lookups map Postal's MessageNotFound to NOT_FOUND without echoing the body", async () => {
  const service = createService()
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      status: "error",
      data: { code: "MessageNotFound", message: "No message found matching id private@example.com" },
    }),
  })) as unknown as typeof fetch

  try {
    await assert.rejects(
      service.getMessageDetails("42"),
      (error: MedusaError) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.NOT_FOUND &&
        error.message === "Postal message was not found"
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("message lookups reject non-numeric ids before calling Postal", async () => {
  const service = createService()
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    throw new Error("must not be called")
  }) as unknown as typeof fetch

  try {
    await assert.rejects(
      service.getMessageDeliveries(" 42x "),
      (error: MedusaError) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.INVALID_DATA
    )
    assert.equal(calls, 0)
  } finally {
    globalThis.fetch = originalFetch
  }
})
