import { MODULE_ID } from "../../constants.mjs";
import { formulaUpdates } from "./formulas.mjs";

const COMMITTED = "v14DataCommitted";
const CLEARED = "v14SourcesCleared";
const PACKS = "v14CompendiumPacks";
const FORMULAS = "v14FormulasConverted2";
// Bump to scan world and module compendiums again after this module learns a new data fix.
const PACK_REVISION = "f3";
const MIGRATION = { pf1: { action: "migration" } };
const PACK_TYPES = new Set(["Actor", "Item", "Scene", "RollTable", "Macro", "JournalEntry"]);

/**
 * Commit fragile Pathfinder migrations for world directories, then compendiums.
 * Map tokens are not given a new skill list: that copy locks the client.
 */
export function init() {
  keepSkillCache();
  let resolve;
  let reject;
  globalThis.__cfV14Migration = new Promise((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  game.settings.register(MODULE_ID, COMMITTED, {
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
  });
  game.settings.register(MODULE_ID, CLEARED, {
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
  });
  game.settings.register(MODULE_ID, FORMULAS, {
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
  });
  game.settings.register(MODULE_ID, PACKS, {
    scope: "world",
    config: false,
    type: Object,
    default: {},
  });
  Hooks.once("ready", () => {
    commitV14Migrations()
      .then(resolve)
      .catch((error) => {
        console.error(`${MODULE_ID} | v14 migration`, error);
        ui.notifications?.error("Pathfinder v14 migration did not finish. It will try again on the next reload.");
        reject(error);
      });
  });
}

/**
 * Pathfinder 12.1 empties `pf1.utils.packs.skills` when the `pf1.skills` setting changes and never
 * refills it, because its generator hands back the first, finished promise. Every actor migrated
 * after that fails with "Cannot read properties of null (reading 'acrobatics')". Ignore the reset;
 * the list is rebuilt on the next reload anyway.
 */
function keepSkillCache() {
  const packs = globalThis.pf1?.utils?.packs;
  if (!packs || Object.getOwnPropertyDescriptor(packs, "skills")?.set) return;
  let skills = packs.skills;
  Object.defineProperty(packs, "skills", {
    get: () => skills,
    set: (value) => {
      if (value) skills = value;
    },
    enumerable: true,
    configurable: true,
  });
}

async function commitV14Migrations() {
  if (!game.user.isActiveGM) return;
  await pathfinderMigration();
  await pf1.utils.packs.generateSkillCache();
  if (!game.settings.get(MODULE_ID, COMMITTED)) {
    ui.notifications?.info("Saving Pathfinder v14 migrations for world actors, items, and scenes.");
    const options = { fast: true, legacy: true, noHooks: true, dialog: null };
    await pf1.migrations.world.migrateActors(options);
    await pf1.migrations.world.migrateItems(options);
    await pf1.migrations.world.migrateScenes(options);
    await game.settings.set(MODULE_ID, COMMITTED, true);
    ui.notifications?.info("Pathfinder v14 migrations for the world directories are saved.");
  }
  // Also retry actors an earlier pass could not finish.
  const unfinished = game.actors.some((actor) => !foundry.utils.isEmpty(actor.system?._pending));
  if (!game.settings.get(MODULE_ID, CLEARED) || unfinished) await clearReseedingSources();
  if (!game.settings.get(MODULE_ID, FORMULAS)) await convertWorldFormulas();
  await migrateCompendiums();
}

/**
 * Pathfinder starts its own world migration at ready and does not wait for it. Running ours beside it
 * creates every skill and spellbook item twice, so wait for its "finished" hook.
 * shortcut: waits for the whole session if Pathfinder's migration stops with an error; reload to try again.
 * @returns {Promise<void>}
 */
function pathfinderMigration() {
  if (!pf1.migrations.check().need) return Promise.resolve();
  return new Promise((resolve) => {
    const id = Hooks.on("pf1.migration.finished", ({ scope } = {}) => {
      if (scope !== "world") return;
      Hooks.off("pf1.migration.finished", id);
      resolve();
    });
  });
}

/**
 * Skill items are created, but the old system.skills object is left in the
 * actor source. Pathfinder rebuilds system._pending from that object on every
 * load, so the migration banner never goes away.
 * @returns {Promise<void>}
 */
async function clearReseedingSources() {
  ui.notifications?.info("Clearing saved fields that keep Pathfinder migration warnings on world actors.");
  let cleared = 0;
  for (const actor of game.actors) {
    try {
      if (await clearActor(actor)) cleared += 1;
    } catch (error) {
      console.error(`${MODULE_ID} | v14 source clear`, actor?.name, actor?.uuid, error);
    }
  }
  await game.settings.set(MODULE_ID, CLEARED, true);
  ui.notifications?.info(`Pathfinder migration warnings were cleared on ${cleared} world actors.`);
}

/**
 * Rewrite formulas Pathfinder 12 can no longer read on world actors, their items, world items, and
 * the items and data that unlinked map tokens changed. See `formulas.mjs`.
 * @returns {Promise<void>}
 */
async function convertWorldFormulas() {
  let count = 0;
  const run = async (document) => {
    try {
      if (await convertFormulas(document)) count += 1;
    } catch (error) {
      console.error(`${MODULE_ID} | v14 formulas`, document?.name, document?.uuid, error);
    }
  };
  for (const actor of game.actors) await run(actor);
  for (const item of game.items) await run(item);
  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (!token.actorLink && token.delta) await run(token.delta);
    }
  }
  await game.settings.set(MODULE_ID, FORMULAS, true);
  if (count) ui.notifications?.info(`Old formulas were rewritten for Pathfinder 12 on ${count} world documents.`);
}

/**
 * Each top-level field that holds an old formula is saved whole, from the data Pathfinder has in
 * memory. A document the database still holds in Pathfinder 11 form (changes as a list) would lose
 * its other entries if only `changes.<id>.formula` were written.
 * @param {object | undefined} system - Source system data.
 * @returns {Record<string, unknown> | null}
 */
function formulaReplacements(system) {
  const updates = formulaUpdates(system, "system", {}, (id) => pf1.utils.compat.getSkillId(id, { warn: false, path: true }));
  const paths = Object.keys(updates);
  if (!paths.length) return null;
  const copy = { system: foundry.utils.deepClone(system) };
  for (const path of paths) foundry.utils.setProperty(copy, path, updates[path]);
  const fields = new Set(paths.map((path) => path.split(".")[1]));
  return Object.fromEntries([...fields].map((key) => [`system.${key}`, new foundry.data.operators.ForcedReplacement(copy.system[key])]));
}

/**
 * @param {foundry.abstract.Document} document - An actor, an item, or an unlinked token's actor delta.
 * @returns {Promise<boolean>} Whether anything was rewritten.
 */
async function convertFormulas(document) {
  let changed = false;
  // An actor that is still pending keeps its old data only in the database; a whole-field write would drop it.
  const pending = !foundry.utils.isEmpty(document.system?._pending);
  const own = pending ? null : formulaReplacements(document._source?.system);
  if (own) {
    await document.update(own, writeOptions(document));
    changed = true;
  }
  const items = [];
  for (const item of document._source?.items ?? []) {
    const updates = formulaReplacements(item.system);
    if (updates) items.push({ _id: item._id, ...updates });
  }
  if (items.length) {
    await document.updateEmbeddedDocuments("Item", items, writeOptions(document));
    changed = true;
  }
  return changed;
}

/**
 * Creature and item compendiums get a real migration. Scene packs only have the
 * old fields removed from token actors, because copying a full skill list onto
 * every map token locks the client.
 * @returns {Promise<void>}
 */
async function migrateCompendiums() {
  const done = { ...game.settings.get(MODULE_ID, PACKS) };
  const packs = [...game.packs].filter(isPathfinderPack);
  const pending = packs.filter((pack) => !isPackDone(pack, done));
  if (!pending.length) return;
  ui.notifications?.info(`Migrating ${pending.length} Pathfinder compendiums. Map tokens are cleared without a new skill list.`);
  for (const pack of pending) {
    try {
      const stuck = await migratePack(pack);
      if (stuck) {
        ui.notifications?.warn(`${stuck} actors in ${pack.collection} could not be migrated and keep their old data. See the console.`);
      }
    } catch (error) {
      console.error(`${MODULE_ID} | v14 compendium`, pack.collection, error);
      ui.notifications?.warn(`Pathfinder compendium ${pack.collection} was not finished. See the console.`);
    }
    // One try per pack and revision. A pack left unrecorded was loaded whole on every GM login, and what
    // failed once fails the same way again. Pathfinder still converts such documents when they are opened.
    done[pack.collection] = packVersion(pack) ?? true;
    await game.settings.set(MODULE_ID, PACKS, done);
    pack.clear();
  }
  ui.notifications?.info("Pathfinder compendium migration finished.");
}

/**
 * Module packs are recorded with the module version they were migrated at, so a
 * module update that adds pre-v14 documents (for example monsters synced from the
 * V13 line) gets its packs scanned again. Already migrated documents are skipped.
 * System and world packs only need one pass.
 * @param {CompendiumCollection} pack
 * @returns {string | null}
 */
function packVersion(pack) {
  // The system's own compendiums ship in current form and only need the one pass.
  if (pack.metadata.packageType === "system") return null;
  if (pack.metadata.packageType !== "module") return PACK_REVISION;
  const version = game.modules.get(pack.metadata.packageName)?.version;
  return version ? `${version}+${PACK_REVISION}` : PACK_REVISION;
}

/**
 * @param {CompendiumCollection} pack
 * @param {Record<string, boolean | string>} done
 * @returns {boolean}
 */
function isPackDone(pack, done) {
  const recorded = done[pack.collection];
  if (!recorded) return false;
  const version = packVersion(pack);
  return version ? recorded === version : true;
}

/**
 * @param {CompendiumCollection} pack
 * @returns {boolean}
 */
function isPathfinderPack(pack) {
  const type = pack.metadata.type;
  if (!PACK_TYPES.has(type)) return false;
  if (pack.metadata.packageType === "world") return game.system.id === "pf1";
  if (pack.metadata.packageType === "system") return pack.metadata.package === "pf1";
  return pack.metadata.system === "pf1";
}

/**
 * @param {CompendiumCollection} pack
 * @returns {Promise<void>}
 */
async function migratePack(pack) {
  await pack.getIndex();
  if (!pack.index.size) return;
  const type = pack.metadata.type;
  // Pathfinder only rewrites actors, items, and scenes. Map scenes stay on the
  // field-clear path so tokens are not given a new skill list.
  if (type !== "Actor" && type !== "Item" && type !== "Scene") return;
  const wasLocked = pack.locked;
  if (wasLocked) await pack.configure({ locked: false });
  try {
    ui.notifications?.info(`Migrating ${pack.metadata.label} (${pack.index.size}).`);
    if (pack.metadata.type === "Actor") return await migrateActorPack(pack);
    else if (pack.metadata.type === "Scene") await migrateScenePack(pack);
    else if (pack.metadata.type === "Item") await migrateItemPack(pack);
  } finally {
    pack.clear();
    if (wasLocked) await pack.configure({ locked: true });
  }
}

/**
 * @param {CompendiumCollection} pack
 * @returns {Promise<void>}
 */
async function migrateActorPack(pack) {
  let count = 0;
  let stuck = 0;
  for (const id of pack.index.keys()) {
    const actor = await pack.getDocument(id);
    if (!actor) continue;
    try {
      await clearActor(actor, { allowPack: true });
      await convertFormulas(actor);
    } catch (error) {
      console.error(`${MODULE_ID} | v14 compendium actor`, actor.name, actor.uuid, error);
    }
    if (!foundry.utils.isEmpty(actor.system?._pending)) {
      stuck += 1;
      console.error(`${MODULE_ID} | v14 compendium actor not migrated`, actor.name, actor.uuid);
    }
    count += 1;
    if (count % 10 === 0) {
      pack.clear();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  return stuck;
}

/**
 * @param {CompendiumCollection} pack
 * @returns {Promise<void>}
 */
async function migrateScenePack(pack) {
  for (const id of pack.index.keys()) {
    const scene = await pack.getDocument(id);
    if (!scene) continue;
    try {
      for (const token of scene.tokens) {
        if (token.actorLink) continue;
        const actor = token.actor;
        if (!actor || foundry.utils.isEmpty(actor.system?._pending)) continue;
        await clearActor(actor, { allowPack: true, allowToken: true, extract: false });
      }
      if (game.user.isGM) {
        await scene.update({ flags: { pf1: { migration: game.system.version } } }, writeOptions(scene));
      }
    } catch (error) {
      console.error(`${MODULE_ID} | v14 compendium scene`, scene.name, scene.uuid, error);
    }
    pack.clear();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/**
 * @param {Actor} actor
 * @param {{ allowPack?: boolean, allowToken?: boolean, extract?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
async function clearActor(actor, { allowPack = false, allowToken = false, extract = true } = {}) {
  if (!actor || (actor.pack && !allowPack) || (actor.isToken && !allowToken)) return false;
  if (foundry.utils.isEmpty(actor.system?._pending)) return false;

  const pending = actor.system._pending;
  const needsSkills = extract && !foundry.utils.isEmpty(pending.skills) && actor.itemTypes.skill.length === 0;
  const needsExtract = extract && Boolean(pending.spells || pending.movement || pending.extranousDetails || pending.extranousAttributes);
  let extracted = !needsExtract;
  if (needsSkills) {
    try {
      const operations = await pf1.migrations.actor.migrate(actor, { legacy: true, commit: false });
      await commitOperations(operations);
    } catch (error) {
      console.error(`${MODULE_ID} | v14 skills`, actor.name, actor.uuid, error);
    }
  }
  // The writes below remove the last copy of the old skills, spellbooks and speeds. Leave the actor
  // pending (it is tried again on the next load) unless Pathfinder saved the items that replace them.
  if (needsSkills && actor.itemTypes.skill.length === 0) return false;
  if (needsExtract && actor._source?.system) {
    try {
      const staged = foundry.utils.deepClone(actor._source.system);
      staged._pending = foundry.utils.deepClone(pending);
      await actor.update({ system: new foundry.data.operators.ForcedReplacement(staged) }, writeOptions(actor));
      const operations = await pf1.migrations.actor.migrate(actor, { legacy: true, commit: false });
      await commitOperations(operations);
      extracted = true;
    } catch (error) {
      console.error(`${MODULE_ID} | v14 extract`, actor.name, actor.uuid, error);
    }
  }

  if (!extracted) return false;
  const current = actor._source?.system;
  if (!current) return false;
  const system = foundry.utils.deepClone(current);
  let changed = false;
  if (system.skills && (actor.itemTypes.skill.length > 0 || !extract)) {
    delete system.skills;
    changed = true;
  }
  if (extracted && system.attributes?.spells?.spellbooks) {
    delete system.attributes.spells;
    changed = true;
  }
  if (system._pending) {
    delete system._pending;
    changed = true;
  }
  if (extracted) changed = deleteLegacyFields(system) || changed;
  if (!changed) return false;
  await actor.update({ system: new foundry.data.operators.ForcedReplacement(system) }, writeOptions(actor));
  return foundry.utils.isEmpty(actor.system?._pending);
}

/**
 * Item compendiums use Pathfinder's own migrator, then save without a socket
 * broadcast. Scene packs never reach this path.
 * @param {CompendiumCollection} pack
 * @returns {Promise<void>}
 */
async function migrateItemPack(pack) {
  let count = 0;
  for (const id of pack.index.keys()) {
    const item = await pack.getDocument(id);
    count += 1;
    if (item && !hasCurrentMigration(item)) {
      try {
        const operations = await pf1.migrations.item.migrate(item, { legacy: true, commit: false });
        await commitOperations(operations);
      } catch (error) {
        console.error(`${MODULE_ID} | v14 compendium item`, item?.name, item?.uuid, error);
      }
    }
    try {
      if (item) await convertFormulas(item);
    } catch (error) {
      console.error(`${MODULE_ID} | v14 compendium formulas`, item?.name, item?.uuid, error);
    }
    if (count % 10 === 0) {
      pack.clear();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
}

/**
 * Foundry 14's `#handleUpdateDocuments` reads `doc._source` before loading a
 * compendium document that the receiving client has not opened. Saving with
 * `broadcast: false` keeps the write on the server and on the GM who already
 * has the document. World documents still broadcast, because every client has
 * those collections.
 * @param {object[] | null | undefined} operations
 * @returns {Promise<void>}
 */
async function commitOperations(operations) {
  if (!operations?.length) return;
  for (const operation of operations) {
    if (operation.pack || operation.parent?.pack) {
      operation.broadcast = false;
      operation.render = false;
    }
  }
  await foundry.documents.modifyBatch(operations);
}

/**
 * @param {foundry.abstract.Document | null | undefined} document
 * @returns {object}
 */
function writeOptions(document) {
  if (!document?.pack) return MIGRATION;
  return { ...MIGRATION, broadcast: false, render: false };
}

/**
 * @param {foundry.abstract.Document | null | undefined} document
 * @returns {boolean}
 */
function hasCurrentMigration(document) {
  const version = document?.flags?.pf1?.migration;
  if (!version) return false;
  return !foundry.utils.isNewerVersion(game.system.version, version);
}

/**
 * @param {object} system
 * @returns {boolean}
 */
function deleteLegacyFields(system) {
  let changed = false;
  if (system.details?.bonusFeatFormula) {
    delete system.details.bonusFeatFormula;
    changed = true;
  }
  if (system.details?.bonusSkillRankFormula) {
    delete system.details.bonusSkillRankFormula;
    changed = true;
  }
  const strength = system.abilities?.str;
  if (strength?.carryBonus !== undefined) {
    delete strength.carryBonus;
    changed = true;
  }
  if (strength?.carryMultiplier !== undefined) {
    delete strength.carryMultiplier;
    changed = true;
  }
  const attributes = system.attributes;
  if (attributes) {
    for (const key of ["naturalAC", "acNotes", "saveNotes", "cmdNotes", "srNotes"]) {
      if (attributes[key] !== undefined) {
        delete attributes[key];
        changed = true;
      }
    }
  }
  return changed;
}
