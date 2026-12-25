import { MODULE_ID } from "../../constants.mjs";
import { isSurgeEnabled } from "../../settings.mjs";

/** The Critical Fail AI Prompt Builder module and its built-in surge prompt. */
const AI_MODULE_ID = "critical-fail-ai";
const AI_TEMPLATE_ID = "surge-generator";
const SPELL_LEVEL = "Spell Level";
const CASTER_LEVEL = "Caster Level";

/**
 * Add a "Generate with AI" button to surged Surge cards when critical-fail-ai is active.
 */
export function registerSurgeAIButton() {
  const onRender = (message, html) => {
    try {
      injectAIButton(message, toElement(html));
    } catch (error) {
      console.error(`${MODULE_ID} | Surge AI button`, error);
    }
  };
  Hooks.on("renderChatMessageHTML", onRender);
  Hooks.on("renderChatMessage", onRender);
}

/** @returns {object|null} the critical-fail-ai API, or null when that module is missing or inactive. */
function getAIApi() {
  const module = game.modules.get(AI_MODULE_ID);
  if (!module?.active) return null;
  return typeof module.api?.open === "function" ? module.api : null;
}

/**
 * @param {ChatMessage} message
 * @param {HTMLElement|null} root
 */
function injectAIButton(message, root) {
  if (!root || !isSurgeEnabled()) return;
  const flags = message?.flags?.[MODULE_ID];
  if (!flags?.surge || !flags.surged) return;
  if (!game.user.isGM && !message.isOwner) return;
  if (!getAIApi()) return;

  const card = root.querySelector(".cf-surge-card");
  if (!card || card.querySelector(".cf-surge-ai")) return;

  const label = game.i18n.localize("CFUTIL.Surge.GenerateAI");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cf-surge-ai";
  button.dataset.tooltip = game.i18n.localize("CFUTIL.Surge.GenerateAIHint");
  button.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles" inert></i> ${foundry.utils.escapeHTML(label)}`;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openSurgeGenerator(message, card);
  });
  card.append(button);
}

/**
 * Open the AI Surge Generator prefilled from a surge card. Outcome is left for the user.
 * @param {ChatMessage} message
 * @param {HTMLElement} card
 */
function openSurgeGenerator(message, card) {
  const api = getAIApi();
  if (!api) {
    ui.notifications.warn(game.i18n.localize("CFUTIL.Surge.GenerateAIMissing"));
    return;
  }
  api.open(AI_TEMPLATE_ID, surgeValues(message, card));
}

/**
 * @param {ChatMessage} message
 * @param {HTMLElement} card
 * @returns {{ spellName?: string, levelType?: string, level?: number, severity?: string }}
 */
export function surgeValues(message, card = null) {
  const flags = message?.flags?.[MODULE_ID] ?? {};
  const values = {};

  const spellName = flags.itemName || (flags.itemUuid ? fromUuidSync(flags.itemUuid)?.name : null);
  if (spellName) values.spellName = spellName;

  const isSphere = flags.casterLevel != null || String(flags.mode ?? "").includes("sphere");
  values.levelType = isSphere ? CASTER_LEVEL : SPELL_LEVEL;

  const level = isSphere ? flags.casterLevel : flags.spellLevel;
  if (Number.isFinite(level)) values.level = level;

  // Cards made before severityLabel was stored still show the band name in the card.
  const severity = flags.severityLabel || card?.querySelector(".cf-surge-severity")?.textContent?.trim();
  if (severity) values.severity = severity;

  return values;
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
