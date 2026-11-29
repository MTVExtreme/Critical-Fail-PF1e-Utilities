import { MODULE_ID } from "./constants.mjs";
import { api as surgeApi } from "./features/surge/index.mjs";
import { api as guileApi } from "./features/guile/index.mjs";
import { api as rollStatsApi } from "./features/rollstats/index.mjs";
import { api as mananiteApi } from "./features/mananite/index.mjs";
import { api as astralApi } from "./features/astral/index.mjs";
import { api as damageAdjustApi } from "./features/damage-adjust/index.mjs";
import { api as turnTimesApi } from "./features/turntime/index.mjs";

export function registerApi() {
  const mod = game.modules.get(MODULE_ID);
  if (!mod) return;

  mod.api = {
    id: MODULE_ID,
    version: mod.version,
    surge: surgeApi,
    guile: guileApi,
    rollStats: rollStatsApi,
    mananite: mananiteApi,
    astral: astralApi,
    damageAdjust: damageAdjustApi,
    turnTimes: turnTimesApi,
  };
}
