import { openTurnTimes } from "./app.mjs";

const BUTTON_CLASS = "cf-turn-times-button";

/** GM-only button at the bottom of the combat tracker, under Add Placeholder Combatant. */
export function registerCombatButton() {
  Hooks.on("renderCombatTracker", (_app, html) => injectButton(html));
  Hooks.on("renderCombatTrackerHTML", (_app, html) => injectButton(html));
}

export function injectExistingCombatButton() {
  const element = ui.combat?.element;
  if (element) injectButton(element);
}

/**
 * @param {JQuery|HTMLElement} html
 */
function injectButton(html) {
  if (!game.user?.isGM) return;
  const root = toElement(html);
  if (!root || root.querySelector(`.${BUTTON_CLASS}`)) return;
  const bar = document.createElement("div");
  bar.className = "cf-turn-times-bar";
  const button = document.createElement("button");
  button.type = "button";
  button.className = BUTTON_CLASS;
  const label = game.i18n.localize("CFUTIL.TurnTimes.Button");
  const hint = game.i18n.localize("CFUTIL.TurnTimes.ButtonHint");
  button.dataset.tooltip = hint === "CFUTIL.TurnTimes.ButtonHint"
    ? "How long each combat turn took, by character or by the GM running NPCs."
    : hint;
  button.innerHTML = `<i class="fa-solid fa-stopwatch" inert></i><span>${label === "CFUTIL.TurnTimes.Button" ? "Turn Times" : label}</span>`;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openTurnTimes();
  });
  bar.append(button);
  const placeholder = root.querySelector("nav.combat-controls.add-placeholder");
  const controls = placeholder ?? [...root.querySelectorAll("nav.combat-controls")].at(-1);
  const parent = controls?.parentElement ?? root;
  parent.append(bar);
}

/**
 * @param {JQuery|HTMLElement|HTMLElement[]} html
 * @returns {HTMLElement|null}
 */
function toElement(html) {
  if (!html) return null;
  if (html instanceof HTMLElement) return html;
  if (Array.isArray(html)) return html[0] ?? null;
  if (html[0] instanceof HTMLElement) return html[0];
  if (typeof html.get === "function") return html.get(0) ?? null;
  return null;
}
