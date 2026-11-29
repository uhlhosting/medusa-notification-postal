import test from "node:test"
import assert from "node:assert/strict"
import { generateKeyPairSync, sign } from "node:crypto"
import { MedusaError } from "@medusajs/framework/utils"
import middlewares, {
  authenticatePostalWebhook,
  POSTAL_SEND_TEST_BODY_LIMIT,
  verifyPostalWebhookSignature,
} from "./middlewares"
import { POSTAL_TEST_MAX_BODY } from "./admin/postal/send-test/validators"

const originalWebhookToken = process.env.POSTAL_WEBHOOK_TOKEN

test.afterEach(() => {
  if (originalWebhookToken === undefined) {
    delete process.env.POSTAL_WEBHOOK_TOKEN
  } else {
    process.env.POSTAL_WEBHOOK_TOKEN = originalWebhookToken
  }
})

test("Postal webhook authentication accepts the exact token", () => {
  process.env.POSTAL_WEBHOOK_TOKEN = "test-webhook-token"
  let nextCalls = 0

  authenticatePostalWebhook(
    { params: { token: "test-webhook-token" } } as never,
    {} as never,
    () => {
      nextCalls++
    }
  )

  assert.equal(nextCalls, 1)
})

test("Postal webhook authentication rejects byte-length mismatches safely", () => {
  process.env.POSTAL_WEBHOOK_TOKEN = "aa"

  assert.throws(
    () =>
      authenticatePostalWebhook(
        { params: { token: "é" } } as never,
        {} as never,
        () => undefined
      ),
    (error: MedusaError) =>
      error instanceof MedusaError &&
      error.type === MedusaError.Types.UNAUTHORIZED
  )
})

test("Postal webhook authentication rejects missing configuration", () => {
  delete process.env.POSTAL_WEBHOOK_TOKEN

  assert.throws(
    () =>
      authenticatePostalWebhook(
        { params: { token: "provided" } } as never,
        {} as never,
        () => undefined
      ),
    (error: MedusaError) =>
      error instanceof MedusaError &&
      error.type === MedusaError.Types.UNAUTHORIZED
  )
})

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
})
const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString()

// Postal is a Rails app: its `to_json` escapes HTML characters, so the signed
// bytes differ from what JSON.stringify would produce for the parsed body.
const rawJson =
  '{"event":"MessageSent","payload":{"status":"Sent","message":{"subject":"\\u003cb\\u003eHi\\u003c/b\\u003e"}}}'
const rawBody = Buffer.from(rawJson)
const sign64 = (algorithm: string, body: Buffer) =>
  sign(algorithm, body, privateKey).toString("base64")

const withPublicKey = (value: string | undefined, run: () => void) => {
  const previous = process.env.POSTAL_WEBHOOK_PUBLIC_KEY
  if (value === undefined) {
    delete process.env.POSTAL_WEBHOOK_PUBLIC_KEY
  } else {
    process.env.POSTAL_WEBHOOK_PUBLIC_KEY = value
  }

  try {
    run()
  } finally {
    if (previous === undefined) {
      delete process.env.POSTAL_WEBHOOK_PUBLIC_KEY
    } else {
      process.env.POSTAL_WEBHOOK_PUBLIC_KEY = previous
    }
  }
}

const runMiddleware = (req: Record<string, unknown>) => {
  let nextCalls = 0
  verifyPostalWebhookSignature(
    { params: { token: "token_abc" }, body: JSON.parse(rawJson), ...req } as any,
    {} as any,
    () => {
      nextCalls += 1
    }
  )
  return nextCalls
}

const assertRejected = (req: Record<string, unknown>) =>
  assert.throws(
    () => runMiddleware(req),
    (error: MedusaError) =>
      error instanceof MedusaError &&
      error.type === MedusaError.Types.UNAUTHORIZED &&
      error.message === "Invalid Postal webhook signature"
  )

test("signature check is skipped when POSTAL_WEBHOOK_PUBLIC_KEY is unset", () => {
  withPublicKey(undefined, () => {
    assert.equal(runMiddleware({ headers: {} }), 1)
  })
  withPublicKey("   ", () => {
    assert.equal(runMiddleware({ headers: {} }), 1)
  })
})

test("accepts a valid SHA256 signature over the raw body bytes", () => {
  assert.notEqual(JSON.stringify(JSON.parse(rawJson)), rawJson)

  withPublicKey(publicPem, () => {
    assert.equal(
      runMiddleware({
        rawBody,
        headers: { "x-postal-signature-256": sign64("sha256", rawBody) },
      }),
      1
    )
  })
})

test("falls back to the legacy SHA1 signature when the SHA256 header is absent", () => {
  withPublicKey(publicPem, () => {
    assert.equal(
      runMiddleware({
        rawBody,
        headers: { "x-postal-signature": sign64("sha1", rawBody) },
      }),
      1
    )
  })
})

test("does not fall back to SHA1 when the SHA256 signature is present but invalid", () => {
  withPublicKey(publicPem, () => {
    assertRejected({
      rawBody,
      headers: {
        "x-postal-signature-256": sign64("sha1", rawBody),
        "x-postal-signature": sign64("sha1", rawBody),
      },
    })
  })
})

test("does not treat blank or duplicate raw SHA256 headers as absent", () => {
  const signature = sign64("sha1", rawBody)

  withPublicKey(publicPem, () => {
    assertRejected({
      rawBody,
      rawHeaders: [
        "X-Postal-Signature-256",
        " \t ",
        "X-Postal-Signature",
        signature,
      ],
      headers: { "x-postal-signature": signature },
    })
    assertRejected({
      rawBody,
      rawHeaders: [
        "X-Postal-Signature-256",
        sign64("sha256", rawBody),
        "x-postal-signature-256",
        sign64("sha256", rawBody),
        "X-Postal-Signature",
        signature,
      ],
      headers: {
        "x-postal-signature-256": sign64("sha256", rawBody),
        "x-postal-signature": signature,
      },
    })
  })
})

test("rejects a tampered body", () => {
  withPublicKey(publicPem, () => {
    assertRejected({
      rawBody: Buffer.from(rawJson.replace("Sent", "Bounced")),
      headers: { "x-postal-signature-256": sign64("sha256", rawBody) },
    })
  })
})

test("rejects a request without a signature header", () => {
  withPublicKey(publicPem, () => {
    assertRejected({ rawBody, headers: {} })
  })
})

test("rejects a request without a preserved raw body", () => {
  withPublicKey(publicPem, () => {
    assertRejected({
      headers: { "x-postal-signature-256": sign64("sha256", rawBody) },
    })
  })
})

test("accepts a JWK-configured key", () => {
  withPublicKey(JSON.stringify(publicKey.export({ format: "jwk" })), () => {
    assert.equal(
      runMiddleware({
        rawBody,
        headers: { "x-postal-signature-256": sign64("sha256", rawBody) },
      }),
      1
    )
  })
})

test("fails closed with a 500 when the configured key is invalid", () => {
  withPublicKey("not-a-key", () => {
    assert.throws(
      () =>
        runMiddleware({
          rawBody,
          headers: { "x-postal-signature-256": sign64("sha256", rawBody) },
        }),
      (error: MedusaError) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.UNEXPECTED_STATE &&
        /not a valid RSA public key/.test(error.message)
    )
  })
})

test("webhook route preserves the raw body and verifies the signature after the token", () => {
  const route = middlewares.routes?.find(
    (entry) => entry.matcher === "/postal/webhooks/:token"
  )

  assert.ok(route)
  assert.deepEqual(route.bodyParser, { sizeLimit: "512kb", preserveRawBody: true })
  const chain = route.middlewares ?? []
  assert.equal(chain.length, 3)
  assert.equal(chain[1], verifyPostalWebhookSignature)
  assert.equal((chain[0] as { name?: string }).name, "authenticatePostalWebhook")
})

test("every route entry uses the non-deprecated `methods` key", () => {
  for (const route of middlewares.routes ?? []) {
    assert.equal("method" in route, false, String(route.matcher))
  }
})

test("every Postal admin route authenticates an admin user first", () => {
  const adminRoutes = (middlewares.routes ?? []).filter(
    (route) => typeof route.matcher === "string" && route.matcher.startsWith("/admin/")
  )
  const matchers = new Set(adminRoutes.map((route) => route.matcher))

  for (const matcher of [
    "/admin/postal/health",
    "/admin/postal/messages/:id",
    "/admin/postal/notifications",
    "/admin/postal/webhooks",
    "/admin/postal/webhook-url",
    "/admin/plugin-settings/postal",
    "/admin/postal/send-test",
  ]) {
    assert.ok(matchers.has(matcher), matcher)
  }
  for (const route of adminRoutes) {
    const first = (route.middlewares ?? [])[0] as { name?: string } | undefined
    assert.equal(first?.name, "authenticateMiddleware", String(route.matcher))
  }
})

const toBytes = (limit: string) => {
  const match = /^(\d+)(kb|mb)$/.exec(limit)
  assert.ok(match, limit)
  return Number(match[1]) * (match[2] === "mb" ? 1024 * 1024 : 1024)
}

test("send-test body parser accepts both body parts at their schema maximum", () => {
  const route = middlewares.routes?.find(
    (entry) => entry.matcher === "/admin/postal/send-test"
  )

  assert.ok(route)
  assert.deepEqual(route.bodyParser, { sizeLimit: POSTAL_SEND_TEST_BODY_LIMIT })
  // html + text at their maximum, plus room for the remaining fields.
  assert.ok(toBytes(POSTAL_SEND_TEST_BODY_LIMIT) > 2 * POSTAL_TEST_MAX_BODY + 64 * 1024)
})
