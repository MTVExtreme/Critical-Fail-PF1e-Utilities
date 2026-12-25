import { MODULE_ID } from "../../constants.mjs";
import { saveCombat } from "./store.mjs";

/** Ignore next-turn double clicks. */
const MIN_TURN_MS = 1000;

/** @type {Map<string, Session>} */
const sessions = new Map();

/**
 * @typedef {object} Session
 * @property {string} sceneId
 * @property {string} sceneName
 * @property {number} startedAt
 * @property {object[]} turns
 * @property {object|null} open
 */

export function registerTurnTimer() {
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.on("deleteCombat", onDeleteCombat);
  Hooks.on("createChatMessage", onSurgeMessage);
}

/** Resume the clock for encounters that are already running after a refresh. */
export function resumeActiveCombats() {
  if (!game.user?.isActiveGM) return;
  for (const combat of game.combats ?? []) {
    if (!combat.started) continue;
    const session = ensureSession(combat);
    if (!session.open) openTurn(combat, game.user.id);
  }
}

/**
 * @param {Combat} combat
 * @param {object} changed
 * @param {object} _options
 * @param {string} userId
 */
/**
 * A surge chat card starts the "after surge" clock on whichever turn is open.
 * @param {ChatMessage} message
 */
function onSurgeMessage(message) {
  try {
    if (!game.user?.isActiveGM) return;
    const data = message?.flags?.[MODULE_ID];
    if (!data?.surge || !data.surged) return;
    const surge = {
      at: Number(message.timestamp) || Date.now(),
      severity: data.severity || "",
      severityLabel: data.severityLabel || data.severity || "",
      severityTotal: optionalNumber(data.severityTotal),
      spellLevel: optionalNumber(data.spellLevel),
      casterLevel: optionalNumber(data.casterLevel),
      source: typeof data.source === "string" ? data.source : "",
    };
    const combat = game.combat;
    const session = combat?.started ? sessions.get(combat.id) : null;
    if (!session?.open) return;
    session.open.surges ??= [];
    const last = session.open.surges.at(-1);
    if (last && Math.abs(last.at - surge.at) < 2000 && last.severity === surge.severity) return;
    session.open.surges.push(surge);
  } catch (error) {
    console.error(`${MODULE_ID} | Surge turn flag`, error);
  }
}

/** @param {unknown} value */
function optionalNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function onUpdateCombat(combat, changed, _options, userId) {
  try {
    if (!game.user?.isActiveGM) return;
    if (!changed || !("turn" in changed || "round" in changed || "started" in changed)) return;
    closeTurn(combat);
    if (combat.started) openTurn(combat, userId);
  } catch (error) {
    console.error(`${MODULE_ID} | Turn timer`, error);
  }
}

/**
 * @param {Combat} combat
 */
function onDeleteCombat(combat) {
  try {
    if (!game.user?.isActiveGM) return;
    closeTurn(combat);
    const session = sessions.get(combat.id);
    sessions.delete(combat.id);
    const saved = combat.getFlag(MODULE_ID, "turnTimes");
    const turns = session?.turns?.length ? session.turns : (Array.isArray(saved?.turns) ? saved.turns : []);
    if (!turns.length) return;
    saveCombat({
      id: combat.id,
      sceneId: session?.sceneId || combat.scene?.id || "",
      sceneName: session?.sceneName || combat.scene?.name || "",
      startedAt: session?.startedAt || saved?.startedAt || turns[0]?.ts || Date.now(),
      endedAt: Date.now(),
      rounds: Math.max(0, Number(combat.round) || 0),
      turns,
    }).catch((error) => console.error(`${MODULE_ID} | Turn timer save`, error));
  } catch (error) {
    console.error(`${MODULE_ID} | Turn timer`, error);
  }
}

/**
 * @param {Combat} combat
 * @returns {Session}
 */
function ensureSession(combat) {
  let session = sessions.get(combat.id);
  if (session) return session;
  const saved = combat.getFlag(MODULE_ID, "turnTimes");
  session = {
    sceneId: combat.scene?.id || "",
    sceneName: combat.scene?.name || "",
    startedAt: Number(saved?.startedAt) || Date.now(),
    turns: Array.isArray(saved?.turns) ? saved.turns.slice() : [],
    open: null,
  };
  sessions.set(combat.id, session);
  return session;
}

/**
 * @param {Combat} combat
 * @param {string} userId
 */
function openTurn(combat, userId) {
  const combatant = combat.combatant;
  if (!combatant) return;
  const session = ensureSession(combat);
  session.open = {
    startedAt: Date.now(),
    round: Number(combat.round) || 0,
    ...identity(combatant, userId),
  };
}

/**
 * @param {Combat} combat
 */
function closeTurn(combat) {
  const session = sessions.get(combat.id) ?? ensureSession(combat);
  const open = session.open;
  if (!open) return;
  session.open = null;
  const ms = Date.now() - open.startedAt;
  if (ms < MIN_TURN_MS) return;
  const surges = Array.isArray(open.surges) ? open.surges : [];
  const first = surges[0] || null;
  const endedAt = Date.now();
  session.turns.push({
    round: open.round,
    actorId: open.actorId,
    name: open.name,
    kind: open.kind,
    whoId: open.whoId,
    whoName: open.whoName,
    ms,
    ts: open.startedAt,
    surges,
    surgeMs: first ? Math.max(0, endedAt - first.at) : null,
  });
  combat.setFlag(MODULE_ID, "turnTimes", { startedAt: session.startedAt, turns: session.turns }).catch((error) => {
    console.error(`${MODULE_ID} | Turn timer flag`, error);
  });
}

/**
 * Player characters are tracked by character. Everyone else is tracked by the GM who advanced the turn.
 * @param {Combatant} combatant
 * @param {string} userId
 */
function identity(combatant, userId) {
  const actor = combatant.actor;
  const playerOwners = game.users.filter((user) => !user.isGM && actor?.testUserPermission?.(user, "OWNER"));
  if (actor && (actor.type === "character" || playerOwners.length)) {
    return {
      kind: "character",
      whoId: actor.id,
      whoName: actor.name,
      actorId: actor.id,
      name: combatant.name || actor.name,
    };
  }
  const actorUser = game.users.get(userId);
  const gm = actorUser?.isGM ? actorUser : game.users.activeGM;
  return {
    kind: "gm",
    whoId: gm?.id || "gm",
    whoName: gm?.name || "GM",
    actorId: actor?.id || "",
    name: combatant.name || actor?.name || "NPC",
  };
}
