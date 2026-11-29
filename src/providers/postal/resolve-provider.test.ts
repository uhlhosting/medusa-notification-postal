import assert from "node:assert/strict"
import test from "node:test"
import { createRequire } from "node:module"
import { asValue } from "@medusajs/framework/awilix"
import { MedusaError, createMedusaContainer } from "@medusajs/framework/utils"
import {
  POSTAL_PROVIDER_ID,
  resolvePostalProvider,
} from "./resolve-provider"

const scopeFor = (notificationModule: unknown, warnings: string[] = []) => ({
  resolve: (key: string) =>
    key === "logger"
      ? { warn: (message: string) => void warnings.push(message) }
      : notificationModule,
})

test("resolvePostalProvider delegates to the Notification module provider registry", () => {
  const provider = { getHealthSnapshot: () => ({ auth_type: "smtp-api", mode: "api" }) }
  let resolvedKey = ""
  let resolvedProviderId = ""
  let receiver: unknown

  const registry = {
    retrieveProviderRegistration(this: unknown, providerId: string) {
      receiver = this
      resolvedProviderId = providerId
      return provider
    },
  }
  const result = resolvePostalProvider({
    resolve: (key) => {
      resolvedKey = key
      return { notificationProviderService_: registry }
    },
  })

  assert.equal(POSTAL_PROVIDER_ID, "postal")
  assert.equal(resolvedKey, "notification")
  assert.equal(resolvedProviderId, "postal")
  // Called as a method: the registry reads its own container.
  assert.equal(receiver, registry)
  assert.equal(result, provider)
})

test("resolvePostalProvider rejects an empty provider registration", () => {
  assert.throws(
    () =>
      resolvePostalProvider(
        scopeFor({
          notificationProviderService_: { retrieveProviderRegistration: () => undefined },
        })
      ),
    /Postal notification provider is not loaded/
  )
})

test("resolvePostalProvider reports an unsupported Notification module loudly", () => {
  for (const notificationModule of [{}, { notificationProviderService_: {} }, undefined]) {
    const warnings: string[] = []

    assert.throws(
      () => resolvePostalProvider(scopeFor(notificationModule, warnings)),
      (error: unknown) =>
        error instanceof MedusaError &&
        error.type === MedusaError.Types.UNEXPECTED_STATE &&
        /not supported/.test(error.message)
    )
    assert.equal(warnings.length, 1)
    assert.match(warnings[0]!, /no provider registry/)
  }
})

test("resolvePostalProvider reports a registry lookup failure as unavailable without echoing it", () => {
  const warnings: string[] = []

  assert.throws(
    () =>
      resolvePostalProvider(
        scopeFor(
          {
            notificationProviderService_: {
              retrieveProviderRegistration: () => {
                throw new Error("Unable to retrieve the notification provider with id: postal")
              },
            },
          },
          warnings
        )
      ),
    (error: unknown) =>
      error instanceof MedusaError &&
      error.type === MedusaError.Types.UNEXPECTED_STATE &&
      error.message === "Postal notification provider is not loaded"
  )
  assert.equal(warnings.length, 1)
  assert.doesNotMatch(warnings[0]!, /Unable to retrieve/)
})

const loadNotificationServices = () => {
  const { discoveryPath } = require("@medusajs/medusa/notification") as {
    discoveryPath: string
  }

  return createRequire(discoveryPath)("./services")
}

// The installed registry throws (it never returns undefined) when no provider
// is registered under the id; that must still read as "not loaded".
test("resolvePostalProvider treats an unregistered provider in the installed registry as not loaded", () => {
  const { NotificationProviderService } = loadNotificationServices()
  const container = createMedusaContainer()
  const registryErrors: string[] = []
  container.register({
    logger: asValue({ error: (message: string) => void registryErrors.push(message) }),
    notificationProviderRepository: asValue({}),
  })
  const registry = new NotificationProviderService(container.cradle)

  assert.throws(
    () => resolvePostalProvider(scopeFor({ notificationProviderService_: registry })),
    (error: unknown) =>
      error instanceof MedusaError &&
      error.type === MedusaError.Types.UNEXPECTED_STATE &&
      error.message === "Postal notification provider is not loaded"
  )
  assert.equal(registryErrors.length, 1)
})

/*
  The registry is internal to @medusajs/notification. Pin the two members the
  lookup depends on against the installed version, so a Medusa upgrade that
  renames either fails here rather than in production.
*/
test("the installed Notification module still exposes the provider registry this lookup reads", () => {
  const { NotificationModuleService, NotificationProviderService } =
    loadNotificationServices()

  assert.equal(
    typeof NotificationProviderService.prototype.retrieveProviderRegistration,
    "function"
  )

  const registry = { retrieveProviderRegistration: () => undefined }
  const service = new NotificationModuleService(
    {
      baseRepository: {},
      notificationService: {},
      notificationProviderService: registry,
    },
    {}
  )
  assert.equal(service.notificationProviderService_, registry)
})
