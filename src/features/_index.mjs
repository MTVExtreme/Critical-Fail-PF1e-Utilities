import * as surge from "./surge/index.mjs";
import * as rollstats from "./rollstats/index.mjs";
import * as mananite from "./mananite/index.mjs";
import * as astral from "./astral/index.mjs";
import * as damageAdjust from "./damage-adjust/index.mjs";
import * as skills from "./skills/background-sets.mjs";
import * as migration from "./migration/v14-commit.mjs";
import * as turntime from "./turntime/index.mjs";

export const features = {
  surge,
  rollstats,
  mananite,
  astral,
  damageAdjust,
  skills,
  migration,
  turntime,
};
