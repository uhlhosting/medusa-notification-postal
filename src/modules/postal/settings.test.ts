import test from "node:test"
import assert from "node:assert/strict"
import {
  getEffectivePostalSettings,
  getPostalSettings,
  getPostalWebhookToken,
  persistPostalSettings,
  toPublicPostalSettings,
  validateModeRequirements,
  POSTAL_SETTINGS_ID,
  type PostalSettingRow,
} from "./settings"
import type { PostalSettingsChange } from "./types"

const row = (overrides: Partial<PostalSettingRow> = {}): PostalSettingRow =>
  ({
    id: POSTAL_SETTINGS_ID,
    auth_type: "smtp-api",
    from_address: "",
    base_url: "",
    test_to: "",
    pending_restart: false,
    revision: 0,
    created_at: new Date("2026-11-01T00:00:00.000Z"),
    updated_at: new Date("2026-11-01T00:00:00.000Z"),
    deleted_at: null,
    ...overrides,
  }) as PostalSettingRow

// Reads go through the generated `listPostalSettings`.
const listing = (record?: PostalSettingRow) => ({
  listPostalSettings: async (filters: unknown, config: unknown) => {
    assert.deepEqual(filters, { id: POSTAL_SETTINGS_ID })
    assert.deepEqual(config, { take: 1 })
    return record ? [record] : []
  },
})

// Saves go through the module service's revision method, which applies the
// change to the stored row (left out = keep, "" = clear).
const saving = (stored?: PostalSettingRow) => {
  const changes: PostalSettingsChange[] = []
  return {
    changes,
    service: {
      savePostalSettingsRevision: async (change: PostalSettingsChange) => {
        changes.push(change)
        const current = row({
          from_address: change.from_address ?? stored?.from_address ?? "",
          base_url: change.base_url ?? stored?.base_url ?? "",
          test_to: change.test_to ?? stored?.test_to ?? "",
          pending_restart: true,
          revision: (stored?.revision ?? 0) + 1,
        })
        return { previous: stored ?? null, current }
      },
    },
  }
}

const withEnv = async (
  overrides: Record<string, string | undefined>,
  run: () => Promise<void>
) => {
  const previous: Record<string, string | undefined> = {}
  for (const key of Object.keys(overrides)) {
    previous[key] = process.env[key]
    if (overrides[key] === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = overrides[key]
    }
  }

  try {
    await run()
  } finally {
    for (const key of Object.keys(previous)) {
      if (previous[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = previous[key]
      }
    }
  }
}

test("getPostalSettings sources secrets from env and non-secret from the record", async () => {
  await withEnv(
    {
      POSTAL_API_KEY: "secret-key",
      POSTAL_WEBHOOK_TOKEN: "whtoken1234",
      POSTAL_FROM: "env@example.com",
      POSTAL_BASE_URL: "https://env.example.com",
      POSTAL_TEST_TO: "env-test@example.com",
    },
    async () => {
      const settings = await getPostalSettings(
        listing(
          row({
            from_address: "db@example.com",
            base_url: "https://db.example.com",
            test_to: "db-test@example.com",
          })
        )
      )

      // DB overrides env for non-secret fields.
      assert.equal(settings.from, "db@example.com")
      assert.equal(settings.base_url, "https://db.example.com")
      assert.equal(settings.test_to, "db-test@example.com")
      // Secrets come from env only.
      assert.equal(settings.api_key, "secret-key")
      assert.equal(settings.webhook_token, "whtoken1234")
      assert.equal(settings.configured.api_key, true)
      assert.equal(settings.configured.webhook_token, true)
      // No secret-derived hints (suffixes/lengths) are exposed anywhere.
      assert.equal("secret_hints" in settings, false)
    }
  )
})

test("getPostalSettings falls back to env when there is no record", async () => {
  await withEnv(
    {
      POSTAL_API_KEY: "",
      POSTAL_WEBHOOK_TOKEN: "",
      POSTAL_FROM: "env@example.com",
      POSTAL_BASE_URL: "https://env.example.com",
      POSTAL_TEST_TO: undefined,
    },
    async () => {
      const settings = await getPostalSettings(listing())
      assert.equal(settings.from, "env@example.com")
      assert.equal(settings.base_url, "https://env.example.com")
      assert.equal(settings.api_key, "")
      assert.equal(settings.configured.api_key, false)
      assert.equal(settings.test_to, null)
    }
  )
})

test("getPostalSettings surfaces a database failure instead of presenting env values", async () => {
  await assert.rejects(
    getPostalSettings({
      listPostalSettings: async () => {
        throw new Error("relation \"postal_setting\" does not exist")
      },
    }),
    /does not exist/
  )
})

test("getPostalWebhookToken reads the trimmed environment secret", async () => {
  await withEnv({ POSTAL_WEBHOOK_TOKEN: "  token_123  " }, async () => {
    assert.equal(getPostalWebhookToken(), "token_123")
  })
  await withEnv({ POSTAL_WEBHOOK_TOKEN: undefined }, async () => {
    assert.equal(getPostalWebhookToken(), "")
  })
})

test("persistPostalSettings saves a revision, trims values and returns the effective settings", async () => {
  await withEnv(
    {
      POSTAL_API_KEY: "env-key",
      POSTAL_WEBHOOK_TOKEN: "env-token",
      POSTAL_FROM: undefined,
      POSTAL_BASE_URL: undefined,
      POSTAL_TEST_TO: undefined,
    },
    async () => {
      const { service, changes } = saving()

      const { settings, previous } = await persistPostalSettings(service, {
        from: "  new@example.com  ",
        base_url: "https://new.example.com",
        test_to: "qa@example.com",
      })

      assert.deepEqual(changes, [
        {
          from_address: "new@example.com",
          base_url: "https://new.example.com",
          test_to: "qa@example.com",
        },
      ])
      assert.equal(previous, null)
      assert.equal(settings.from, "new@example.com")
      assert.equal(settings.api_key, "env-key")
      assert.equal(settings.webhook_token, "env-token")
    }
  )
})

test("persistPostalSettings leaves out fields that were not sent, so they keep their stored value", async () => {
  await withEnv(
    { POSTAL_FROM: undefined, POSTAL_BASE_URL: undefined, POSTAL_TEST_TO: undefined },
    async () => {
      const stored = row({
        from_address: "old@example.com",
        base_url: "https://old.example.com",
        test_to: "old-test@example.com",
        revision: 2,
      })
      const { service, changes } = saving(stored)

      const { settings, previous } = await persistPostalSettings(service, {
        from: "changed@example.com",
      })

      assert.deepEqual(changes, [{ from_address: "changed@example.com" }])
      assert.equal(previous, stored)
      assert.equal(settings.from, "changed@example.com")
      assert.equal(settings.base_url, "https://old.example.com")
      assert.equal(settings.test_to, "old-test@example.com")
    }
  )
})

test("persistPostalSettings clears a stored override when a field is sent empty", async () => {
  await withEnv(
    {
      POSTAL_FROM: "env-from@example.com",
      POSTAL_BASE_URL: undefined,
      POSTAL_TEST_TO: "env-test@example.com",
    },
    async () => {
      const { service, changes } = saving(
        row({
          from_address: "old@example.com",
          base_url: "https://old.example.com",
          test_to: "old-test@example.com",
        })
      )

      // `from` is left out (keeps its value); `test_to` is cleared; `base_url`
      // is whitespace only, which counts as cleared too.
      const { settings } = await persistPostalSettings(service, {
        test_to: "",
        base_url: "   ",
      })

      assert.deepEqual(changes, [{ base_url: "", test_to: "" }])
      // The returned snapshot is the effective value a re-read would produce:
      // the cleared fields fall back to the environment, not to the old row.
      assert.equal(settings.from, "old@example.com")
      assert.equal(settings.test_to, "env-test@example.com")
      assert.equal(settings.base_url, null)
    }
  )
})

test("persistPostalSettings does not swallow database write failures", async () => {
  await assert.rejects(
    persistPostalSettings(
      {
        savePostalSettingsRevision: async () => {
          throw new Error("database unavailable")
        },
      },
      { from: "changed@example.com" }
    ),
    /database unavailable/
  )
})

test("toPublicPostalSettings strips secret values and hints", async () => {
  await withEnv(
    { POSTAL_API_KEY: "secret-key", POSTAL_WEBHOOK_TOKEN: "whtoken1234" },
    async () => {
      const publicView = toPublicPostalSettings(getEffectivePostalSettings(null))
      assert.equal(publicView.api_key, "")
      assert.equal(publicView.webhook_token, "")
      // Configured booleans remain; no secret material or hints leak through.
      assert.equal(publicView.configured.api_key, true)
      assert.equal(publicView.configured.webhook_token, true)
      assert.equal("secret_hints" in publicView, false)
      assert.equal(JSON.stringify(publicView).includes("secret-key"), false)
      assert.equal(JSON.stringify(publicView).includes("whtoken1234"), false)
    }
  )
})

test("validateModeRequirements enforces from, base_url, and api_key", async () => {
  await withEnv(
    { POSTAL_API_KEY: "", POSTAL_FROM: undefined, POSTAL_BASE_URL: undefined },
    async () => {
      assert.equal(
        validateModeRequirements(getEffectivePostalSettings(null)),
        "POSTAL_FROM is required"
      )
      assert.equal(
        validateModeRequirements(
          getEffectivePostalSettings(row({ from_address: "a@b.com" }))
        ),
        "POSTAL_BASE_URL is required for API mode"
      )
      assert.equal(
        validateModeRequirements(
          getEffectivePostalSettings(
            row({ from_address: "a@b.com", base_url: "https://p" })
          )
        ),
        "POSTAL_API_KEY is required for API mode"
      )
    }
  )

  await withEnv({ POSTAL_API_KEY: "k" }, async () => {
    assert.equal(
      validateModeRequirements(
        getEffectivePostalSettings(
          row({ from_address: "a@b.com", base_url: "https://p" })
        )
      ),
      null
    )
  })
})
