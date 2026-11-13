import test from "node:test"
import assert from "node:assert/strict"
import { MedusaError } from "@medusajs/framework/utils"
import {
  POSTAL_PLUGIN_MODULE,
  resolveOptionalPostalModule,
  resolvePostalModule,
} from "./constants"

const scope = (registered: unknown) => {
  const calls: unknown[][] = []
  return {
    calls,
    scope: {
      resolve: (key: string, options?: { allowUnregistered?: boolean }) => {
        calls.push([key, options])
        return registered
      },
    },
  }
}

test("resolvePostalModule returns the registered module service", () => {
  const service = { fakeService: true }
  const { scope: container, calls } = scope(service)

  assert.strictEqual(resolvePostalModule(container), service)
  assert.deepEqual(calls, [[POSTAL_PLUGIN_MODULE, { allowUnregistered: true }]])
})

test("resolvePostalModule reports a missing registration as an error", () => {
  assert.throws(
    () => resolvePostalModule(scope(undefined).scope),
    (error: unknown) =>
      error instanceof MedusaError &&
      error.type === MedusaError.Types.UNEXPECTED_STATE &&
      error.message === "Postal module is not registered"
  )
})

test("resolvePostalModule does not swallow container failures", () => {
  assert.throws(
    () =>
      resolvePostalModule({
        resolve: () => {
          throw new Error("container exploded")
        },
      }),
    /container exploded/
  )
})

test("resolveOptionalPostalModule returns undefined when the module is not registered", () => {
  assert.equal(resolveOptionalPostalModule(scope(undefined).scope), undefined)
  assert.equal(resolveOptionalPostalModule(scope(null).scope), undefined)
})
