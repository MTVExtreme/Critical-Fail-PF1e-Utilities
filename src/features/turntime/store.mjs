import { MODULE_ID, TURN_TIMES_SETTING } from "../../constants.mjs";

const MAX_COMBATS = 300;

/**
 * @typedef {object} TurnRecord
 * @property {number} round
 * @property {string} actorId
 * @property {string} name Token or creature name
 * @property {"character"|"gm"} kind
 * @property {string} whoId Character id, or GM user id
 * @property {string} whoName
 * @property {number} ms
 * @property {number} ts
 */

/**
 * @typedef {object} CombatRecord
 * @property {string} id
 * @property {string} sceneId
 * @property {string} sceneName
 * @property {number} startedAt
 * @property {number} endedAt
 * @property {number} rounds
 * @property {TurnRecord[]} turns
 */

export function emptyStore() {
  return { v: 1, combats: [] };
}

/**
 * @param {unknown} raw
 * @returns {ReturnType<typeof emptyStore>}
 */
export function normalizeStore(raw) {
  const data = emptyStore();
  const combats = raw && typeof raw === "object" ? raw.combats : null;
  if (!Array.isArray(combats)) return data;
  for (const combat of combats) {
    if (!combat || typeof combat !== "object") continue;
    const turns = Array.isArray(combat.turns) ? combat.turns.filter(validTurn).map(copyTurn) : [];
    if (!turns.length) continue;
    data.combats.push({
      id: combatId(combat, turns),
      sceneId: typeof combat.sceneId === "string" ? combat.sceneId : "",
      sceneName: typeof combat.sceneName === "string" ? combat.sceneName : "",
      startedAt: Number(combat.startedAt) || turns[0].ts,
      endedAt: Number(combat.endedAt) || turns.at(-1).ts,
      rounds: Math.max(0, Math.floor(Number(combat.rounds) || 0)),
      turns,
    });
  }
  return data;
}

function combatId(combat, turns) {
  const id = typeof combat.id === "string" ? combat.id.trim() : "";
  if (id) return id;
  const stamp = Number(combat.endedAt) || turns.at(-1)?.ts || 0;
  return `unsaved-${stamp}-${turns.length}`;
}

function validTurn(turn) {
  return turn && typeof turn === "object" && Number.isFinite(Number(turn.ms)) && Number.isFinite(Number(turn.ts));
}

function copyTurn(turn) {
  return {
    round: Math.max(0, Math.floor(Number(turn.round) || 0)),
    actorId: typeof turn.actorId === "string" ? turn.actorId : "",
    name: typeof turn.name === "string" ? turn.name : "",
    kind: turn.kind === "character" ? "character" : "gm",
    whoId: typeof turn.whoId === "string" ? turn.whoId : "",
    whoName: typeof turn.whoName === "string" ? turn.whoName : "",
    ms: Math.max(0, Math.floor(Number(turn.ms) || 0)),
    ts: Number(turn.ts) || 0,
    surgeMs: optionalWhole(turn.surgeMs),
    surges: Array.isArray(turn.surges) ? turn.surges.filter(validSurge).map(copySurge) : [],
  };
}

function validSurge(surge) {
  return surge && typeof surge === "object" && Number.isFinite(Number(surge.at));
}

/** Null stays null. Number(null) is 0, so a bare Number() check would invent a level. */
function optionalWhole(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
}

function copySurge(surge) {
  return {
    at: Number(surge.at) || 0,
    severity: typeof surge.severity === "string" ? surge.severity : "",
    severityLabel: typeof surge.severityLabel === "string" ? surge.severityLabel : "",
    severityTotal: optionalWhole(surge.severityTotal),
    spellLevel: optionalWhole(surge.spellLevel),
    casterLevel: optionalWhole(surge.casterLevel),
    source: typeof surge.source === "string" ? surge.source : "",
  };
}

export function getStoreData() {
  return normalizeStore(game.settings.get(MODULE_ID, TURN_TIMES_SETTING));
}

/**
 * @param {CombatRecord} combat
 */
export async function saveCombat(combat) {
  if (!game.user?.isActiveGM) return;
  if (!combat?.turns?.length) return;
  const data = getStoreData();
  data.combats = data.combats.filter((entry) => entry.id !== combat.id);
  data.combats.push(combat);
  data.combats.sort((a, b) => a.endedAt - b.endedAt);
  if (data.combats.length > MAX_COMBATS) data.combats.splice(0, data.combats.length - MAX_COMBATS);
  await game.settings.set(MODULE_ID, TURN_TIMES_SETTING, data);
  Hooks.callAll("cfTurnTimesUpdated", data);
}

/**
 * Drop one saved combat so its turns no longer count.
 * @param {string} id
 */
export async function removeCombat(id) {
  if (!game.user?.isGM) return;
  const key = String(id || "");
  if (!key) return;
  const data = getStoreData();
  const next = data.combats.filter((combat) => combat.id !== key);
  if (next.length === data.combats.length) return;
  data.combats = next;
  await game.settings.set(MODULE_ID, TURN_TIMES_SETTING, data);
  Hooks.callAll("cfTurnTimesUpdated", data);
}

export async function clearStore() {
  await game.settings.set(MODULE_ID, TURN_TIMES_SETTING, emptyStore());
  Hooks.callAll("cfTurnTimesUpdated", emptyStore());
}
