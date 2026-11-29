import test from "node:test"
import assert from "node:assert/strict"
import syncPostalSettingsLoader, {
  POSTAL_SETTING_DATA_SERVICE,
} from "./sync-postal-settings"
import { POSTAL_PLUGIN_MODULE, POSTAL_SETTINGS_ID } from "../constants"

type Row = {
  id: string
  auth_type: string
  from_address: string
  base_url: string
  test_to: string
  pending_restart: boolean
  revision: number
}

const savedRow: Row = {
  id: POSTAL_SETTINGS_ID,
  auth_type: "smtp-api",
  from_address: "saved@example.test",
  base_url: "https://saved.example.test",
  test_to: "qa@example.test",
  pending_restart: true,
  revision: 7,
}

/*
  The module's LOCAL container: the logger and the generated data service are
  registered there. Anything else, including the module service itself (which
  Medusa registers in the outer container only after every loader has run),
  fails to resolve.
*/
const createContainer = (dataService: Record<string, unknown>) => {
  const warnings: string[] = []
  const registered: Record<string, unknown> = {}
  const resolved: string[] = []
  return {
    warnings,
    registered,
    resolved,
    container: {
      register: (registrations: Record<string, { resolve: () => unknown }>) => {
        for (const [key, resolver] of Object.entries(registrations)) {
          registered[key] = resolver.resolve()
        }
      },
      resolve: (key: string) => {
        resolved.push(key)
        if (key === "logger") {
          return { warn: (message: unknown) => warnings.push(String(message)) }
        }
        if (key === POSTAL_SETTING_DATA_SERVICE) {
          return dataService
        }
        throw new Error(`Could not resolve '${key}'`)
      },
    } as never,
  }
}

const withCleanEnv = async (run: () => Promise<void>) => {
  const keys = ["POSTAL_FROM", "POSTAL_BASE_URL", "POSTAL_TEST_TO"] as const
  const saved = keys.map((key) => [key, process.env[key]] as const)
  for (const key of keys) delete process.env[key]
  try {
    await run()
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test("registers a frozen snapshot of the saved row, read once through the data service", async () => {
  const lists: unknown[][] = []
  const { container, registered, resolved } = createContainer({
    list: async (...args: unknown[]) => {
      lists.push(args)
      return [{ ...savedRow, created_at: new Date(), updated_at: new Date() }]
    },
  })

  await syncPostalSettingsLoader({ container } as never)

  assert.deepEqual(lists, [[{ id: POSTAL_SETTINGS_ID }, { take: 1 }]])
  assert.equal(resolved.includes(POSTAL_PLUGIN_MODULE), false)
  const snapshot = registered.postalBootSettings as Record<string, unknown>
  assert.deepEqual(snapshot, {
    id: POSTAL_SETTINGS_ID,
    auth_type: "smtp-api",
    from_address: "saved@example.test",
    base_url: "https://saved.example.test",
    test_to: "qa@example.test",
    revision: 7,
  })
  assert.equal(Object.isFrozen(snapshot), true)
})

test("writes nothing and leaves the environment untouched", async () => {
  await withCleanEnv(async () => {
    const writes: string[] = []
    const { container } = createContainer({
      list: async () => [savedRow],
      create: async () => writes.push("create"),
      update: async () => writes.push("update"),
    })

    await syncPostalSettingsLoader({ container } as never)

    assert.deepEqual(writes, [])
    assert.equal(process.env.POSTAL_FROM, undefined)
    assert.equal(process.env.POSTAL_BASE_URL, undefined)
    assert.equal(process.env.POSTAL_TEST_TO, undefined)
  })
})

test("does not seed a row from the environment when none exists", async () => {
  await withCleanEnv(async () => {
    process.env.POSTAL_FROM = "env@example.test"
    process.env.POSTAL_BASE_URL = "https://env.example.test"
    const writes: string[] = []
    const { container, registered } = createContainer({
      list: async () => [],
      create: async () => writes.push("create"),
    })

    await syncPostalSettingsLoader({ container } as never)

    // The environment applies on read; a seeded copy would shadow later
    // changes to it.
    assert.deepEqual(writes, [])
    assert.equal(registered.postalBootSettings, null)
  })
})

test("blocks persisted settings and logs the cause when the row cannot be read", async () => {
  const { container, warnings, registered } = createContainer({
    list: async () => {
      throw new Error("relation \"postal_setting\" does not exist")
    },
  })

  // An uncaught loader error makes Medusa register the module as undefined,
  // taking every Postal route down, so the loader catches. The cause has to be
  // interpolated, because the logger drops extra arguments.
  await syncPostalSettingsLoader({ container } as never)

  assert.deepEqual(registered.postalBootSettings, { unavailable: true })
  assert.equal(warnings.length, 1)
  assert.match(warnings[0]!, /configuration is blocked/)
  assert.match(warnings[0]!, /relation "postal_setting" does not exist/)
})
