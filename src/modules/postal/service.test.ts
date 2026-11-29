import test from "node:test"
import assert from "node:assert/strict"
import { LockMode } from "@medusajs/framework/mikro-orm/core"
import PostalPluginModuleService from "./service"
import { POSTAL_SETTINGS_ID } from "./constants"
import type {
  PostalBootSettingsState,
  PostalSettingRow,
} from "./types"

type Row = Pick<
  PostalSettingRow,
  | "id"
  | "auth_type"
  | "from_address"
  | "base_url"
  | "test_to"
  | "pending_restart"
  | "revision"
>

const storedRow = (overrides: Partial<Row> = {}): Row => ({
  id: POSTAL_SETTINGS_ID,
  auth_type: "smtp-api",
  from_address: "saved@example.test",
  base_url: "https://postal.example.test",
  test_to: "qa@example.test",
  pending_restart: true,
  revision: 3,
  ...overrides,
})

/*
  The module service with its generated data methods replaced by an in-memory
  row. The base repository runs the transaction callback directly, so the
  methods' own transaction and locking behaviour is what is under test.
*/
const createService = (
  stored: Row | undefined,
  postalBootSettings: PostalBootSettingsState = null
) => {
  const state = { row: stored ? { ...stored } : undefined }
  const calls: Array<{ method: string; args: unknown[] }> = []
  const service = new PostalPluginModuleService(
    {
      postalBootSettings,
      baseRepository: {
        getFreshManager: () => ({ fresh: true }),
        transaction: async (run: (manager: unknown) => Promise<unknown>) =>
          await run({ transaction: true }),
      },
    } as never,
    {}
  )

  Object.assign(service, {
    listPostalSettings: async (...args: unknown[]) => {
      calls.push({ method: "list", args })
      return state.row ? [{ ...state.row }] : []
    },
    createPostalSettings: async (data: Row) => {
      calls.push({ method: "create", args: [data] })
      state.row = { ...data }
      return { ...data }
    },
    updatePostalSettings: async (data: Partial<Row> & { id: string }) => {
      calls.push({ method: "update", args: [data] })
      state.row = { ...(state.row as Row), ...data }
      return { ...state.row }
    },
  })

  return { service, state, calls }
}

const listOptions = (call: { args: unknown[] }) => call.args[1]
const listContext = (call: { args: unknown[] }) =>
  call.args[2] as { transactionManager?: unknown }

test("a save locks the settings row inside a transaction and creates revision 1", async () => {
  const { service, state, calls } = createService(undefined)

  const { previous, current } = await service.savePostalSettingsRevision({
    from_address: "new@example.test",
  })

  assert.equal(previous, null)
  assert.deepEqual(listOptions(calls[0]!), {
    take: 1,
    options: { lockMode: LockMode.PESSIMISTIC_WRITE },
  })
  assert.deepEqual(listContext(calls[0]!).transactionManager, { transaction: true })
  assert.equal(calls[1]?.method, "create")
  assert.deepEqual(current, {
    id: POSTAL_SETTINGS_ID,
    auth_type: "smtp-api",
    from_address: "new@example.test",
    base_url: "",
    test_to: "",
    pending_restart: true,
    revision: 1,
  })
  assert.equal(state.row?.revision, 1)
})

test("a save keeps fields it does not carry, clears empty ones and bumps the revision", async () => {
  const stored = storedRow({ pending_restart: false })
  const { service, state, calls } = createService(stored)

  const { previous } = await service.savePostalSettingsRevision({ test_to: "" })

  assert.deepEqual(previous, stored)
  assert.equal(calls[1]?.method, "update")
  assert.equal(state.row?.from_address, "saved@example.test")
  assert.equal(state.row?.base_url, "https://postal.example.test")
  assert.equal(state.row?.test_to, "")
  assert.equal(state.row?.pending_restart, true)
  assert.equal(state.row?.revision, 4)
})

test("a save that repeats the stored values is still a new revision", async () => {
  const { service, state } = createService(storedRow())

  await service.savePostalSettingsRevision({
    from_address: "saved@example.test",
    base_url: "https://postal.example.test",
    test_to: "qa@example.test",
  })

  assert.equal(state.row?.revision, 4)
})

const bootSnapshot = (overrides: Partial<Row> = {}) => {
  const { pending_restart: _ignored, ...snapshot } = storedRow(overrides)
  return Object.freeze(snapshot)
}

test("acknowledgment clears the pending restart for the revision this process booted with", async () => {
  const { service, state, calls } = createService(storedRow(), bootSnapshot())

  assert.equal(await service.acknowledgeBootSettings(), true)
  assert.equal(state.row?.pending_restart, false)
  assert.deepEqual(listOptions(calls[0]!), {
    take: 1,
    options: { lockMode: LockMode.PESSIMISTIC_WRITE },
  })
  assert.deepEqual(calls[1]?.args, [{ id: POSTAL_SETTINGS_ID, pending_restart: false }])
})

test("acknowledgment leaves a later save pending", async () => {
  const { service, state, calls } = createService(
    storedRow({ revision: 4 }),
    bootSnapshot({ revision: 3 })
  )

  assert.equal(await service.acknowledgeBootSettings(), false)
  assert.equal(state.row?.pending_restart, true)
  assert.equal(calls.some((call) => call.method === "update"), false)
})

test("acknowledgment refuses values the process did not boot with", async () => {
  for (const field of ["from_address", "base_url", "test_to", "auth_type"] as const) {
    const { service, state } = createService(
      storedRow(),
      bootSnapshot({ [field]: "other" })
    )

    assert.equal(await service.acknowledgeBootSettings(), false)
    assert.equal(state.row?.pending_restart, true)
  }
})

test("acknowledgment does nothing without a usable boot snapshot", async () => {
  for (const snapshot of [null, Object.freeze({ unavailable: true as const })]) {
    const { service, calls } = createService(storedRow(), snapshot)

    assert.equal(await service.acknowledgeBootSettings(), false)
    assert.equal(calls.length, 0)
  }
})

test("acknowledgment writes nothing when the matching row is already acknowledged", async () => {
  const { service, calls } = createService(
    storedRow({ pending_restart: false }),
    bootSnapshot()
  )

  assert.equal(await service.acknowledgeBootSettings(), true)
  assert.equal(calls.some((call) => call.method === "update"), false)
})
