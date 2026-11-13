import { randomUUID } from "node:crypto"
import type { EntityManager } from "@medusajs/framework/mikro-orm/knex"
import { LockMode } from "@medusajs/framework/mikro-orm/core"
import type { Context } from "@medusajs/framework/types"
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaService,
} from "@medusajs/framework/utils"
import { POSTAL_SETTINGS_ID } from "./constants"
import PostalSetting from "./models/postal-setting"
import PostalWebhookEvent from "./models/postal-webhook-event"
import {
  resolvePostalPluginOptions,
  type PostalPluginOptions,
  type ResolvedPostalPluginOptions,
} from "./options"
import type {
  PostalBootSettings,
  PostalBootSettingsState,
  PostalSettingRow,
  PostalSettingsChange,
  PostalSettingsRevision,
} from "./types"

type InjectedDependencies = {
  // Registered by the module loader before Medusa constructs this service.
  postalBootSettings: PostalBootSettingsState
}

// Reading the settings row FOR UPDATE serialises a save against the restart
// acknowledgment, so neither can act on a revision the other just replaced.
const lockedSettingsRow = {
  take: 1,
  options: { lockMode: LockMode.PESSIMISTIC_WRITE },
}

const matchesBootSettings = (
  row: PostalSettingRow,
  snapshot: PostalBootSettings
) =>
  row.revision === snapshot.revision &&
  row.auth_type === snapshot.auth_type &&
  row.from_address === snapshot.from_address &&
  row.base_url === snapshot.base_url &&
  row.test_to === snapshot.test_to

class PostalPluginModuleService extends MedusaService({
  PostalSetting,
  PostalWebhookEvent,
}) {
  readonly bootSettings: PostalBootSettingsState
  protected readonly pluginOptions_: ResolvedPostalPluginOptions

  // Medusa constructs a module service as (cradle, moduleOptions,
  // moduleDeclaration); for a plugin module the options are the plugin's own.
  constructor(
    { postalBootSettings }: InjectedDependencies,
    moduleOptions?: PostalPluginOptions
  ) {
    super(...arguments)
    this.pluginOptions_ = resolvePostalPluginOptions(moduleOptions)
    this.bootSettings = postalBootSettings ?? null
  }

  /**
   * Saves the non-secret settings as a new revision and flags a restart. Every
   * accepted save gets a distinct revision, including one that repeats the
   * stored values, so an older running process can never acknowledge it.
   */
  @InjectManager()
  async savePostalSettingsRevision(
    change: PostalSettingsChange,
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<PostalSettingsRevision> {
    return await this.savePostalSettingsRevision_(change, sharedContext)
  }

  @InjectTransactionManager()
  protected async savePostalSettingsRevision_(
    change: PostalSettingsChange,
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<PostalSettingsRevision> {
    const [previous] = await this.listPostalSettings(
      { id: POSTAL_SETTINGS_ID },
      lockedSettingsRow,
      sharedContext
    )
    const data = {
      id: POSTAL_SETTINGS_ID,
      auth_type: "smtp-api",
      from_address: change.from_address ?? previous?.from_address ?? "",
      base_url: change.base_url ?? previous?.base_url ?? "",
      test_to: change.test_to ?? previous?.test_to ?? "",
      pending_restart: true,
      revision: (previous?.revision ?? 0) + 1,
    }
    const current = previous
      ? await this.updatePostalSettings(data, sharedContext)
      : await this.createPostalSettings(data, sharedContext)

    return { previous: previous ?? null, current }
  }

  /**
   * Clears `pending_restart` once the running provider has applied the boot
   * snapshot. Only the exact revision and values this process booted with are
   * acknowledged; a later save stays pending until the next restart.
   * Resolves true when the stored row matches the running configuration.
   */
  @InjectManager()
  async acknowledgeBootSettings(
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<boolean> {
    return await this.acknowledgeBootSettings_(sharedContext)
  }

  @InjectTransactionManager()
  protected async acknowledgeBootSettings_(
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<boolean> {
    const snapshot = this.bootSettings
    if (!snapshot || "unavailable" in snapshot) {
      return false
    }

    const [row] = await this.listPostalSettings(
      { id: snapshot.id },
      lockedSettingsRow,
      sharedContext
    )
    if (!row || !matchesBootSettings(row, snapshot)) {
      return false
    }

    if (row.pending_restart) {
      await this.updatePostalSettings(
        { id: row.id, pending_restart: false },
        sharedContext
      )
    }

    return true
  }

  // Publication receipts are the one place this module uses compare-and-set
  // SQL (invariant 9): an atomic owner fence the data primitives cannot express.
  @InjectManager()
  async claimWebhookPublication(
    id: string,
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<string | null> {
    return await this.claimWebhookPublication_(id, sharedContext)
  }

  @InjectTransactionManager()
  protected async claimWebhookPublication_(
    id: string,
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<string | null> {
    const owner = randomUUID()
    const rows = await sharedContext.transactionManager!.execute(
      `update "postal_webhook_events" set publication_owner = ?, publication_expires_at = now() + interval '2 minutes', updated_at = now() where id = ? and published_at is null and deleted_at is null and (publication_owner is null or publication_expires_at <= now()) returning id`,
      [owner, id]
    )
    return rows.length ? owner : null
  }

  @InjectManager()
  async settleWebhookPublication(
    id: string,
    owner: string,
    success: boolean,
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<boolean> {
    return await this.settleWebhookPublication_(id, owner, success, sharedContext)
  }

  @InjectTransactionManager()
  protected async settleWebhookPublication_(
    id: string,
    owner: string,
    success: boolean,
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<boolean> {
    const rows = await sharedContext.transactionManager!.execute(
      `update "postal_webhook_events" set published_at = case when ? then now() else published_at end, publication_owner = null, publication_expires_at = null, updated_at = now() where id = ? and publication_owner = ? and published_at is null and deleted_at is null returning id`,
      [success, id, owner]
    )
    return Boolean(rows.length)
  }

  async getPluginOptions(): Promise<ResolvedPostalPluginOptions> {
    return this.pluginOptions_
  }
}

export default PostalPluginModuleService
