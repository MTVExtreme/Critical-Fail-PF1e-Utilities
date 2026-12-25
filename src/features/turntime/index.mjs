import { openTurnTimes } from "./app.mjs";
import { injectExistingCombatButton, registerCombatButton } from "./directory.mjs";
import { clearStore, getStoreData, removeCombat } from "./store.mjs";
import { registerTurnTimer, resumeActiveCombats } from "./tracker.mjs";

export function init() {}

export function pf1PostInit() {}

export function setup() {
  registerCombatButton();
  registerTurnTimer();
}

export function ready() {
  injectExistingCombatButton();
  resumeActiveCombats();
}

export const api = {
  open: openTurnTimes,
  getData: getStoreData,
  clear: clearStore,
  remove: removeCombat,
};
