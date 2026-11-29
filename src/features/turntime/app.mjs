import { MODULE_ID, TURN_TIMES_SETTING } from "../../constants.mjs";
import { rangeFromFilter, toDateInput } from "../rollstats/stats.mjs";
import { clearStore, getStoreData, removeCombat } from "./store.mjs";
import { durationChart, formatDuration, summarizePeople, turnsInRange } from "./stats.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const PRESETS = ["all", "today", "yesterday", "7d", "30d", "date", "custom"];

const COLUMNS = [
  { key: "name", pick: (row) => row.name },
  { key: "kind", pick: (row) => row.kind },
  { key: "turns", pick: (row) => row.turns },
  { key: "surgeTurns", pick: (row) => row.surgeTurns },
  { key: "averageMs", pick: (row) => row.averageMs },
  { key: "averageSurgeMs", pick: (row) => row.averageSurgeMs },
  { key: "averageSeverity", pick: (row) => row.averageSeverity },
  { key: "averageSpell", pick: (row) => row.averageSpell ?? -1 },
  { key: "averageCaster", pick: (row) => row.averageCaster ?? -1 },
  { key: "longestMs", pick: (row) => row.longestMs },
  { key: "combatCount", pick: (row) => row.combatCount },
];

const TEXT = {
  "CFUTIL.TurnTimes.Title": "Combat Turn Times",
  "CFUTIL.TurnTimes.Search": "Find",
  "CFUTIL.TurnTimes.SearchPlaceholder": "Name…",
  "CFUTIL.TurnTimes.Clear": "Clear turn history",
  "CFUTIL.TurnTimes.ClearTitle": "Clear Turn Times",
  "CFUTIL.TurnTimes.ClearConfirm": "Delete every saved combat's turn times? This cannot be undone.",
  "CFUTIL.TurnTimes.Remove": "Remove",
  "CFUTIL.TurnTimes.RemoveTitle": "Remove combat",
  "CFUTIL.TurnTimes.RemoveConfirm": "Remove this combat from the turn times? Its turns will no longer count.",
  "CFUTIL.TurnTimes.RemoveHint": "remove a row to drop a mock fight or social turn order from the counts",
  "CFUTIL.TurnTimes.Who": "Who",
  "CFUTIL.TurnTimes.CombatCount": "{count} combats",
  "CFUTIL.TurnTimes.TurnCount": "{count} turns",
  "CFUTIL.TurnTimes.PeopleHeader": "Who takes the longest",
  "CFUTIL.TurnTimes.ClickHint": "click a row for that person's turns",
  "CFUTIL.TurnTimes.ChartHeader": "Average turn",
  "CFUTIL.TurnTimes.CombatsHeader": "Past combats",
  "CFUTIL.TurnTimes.Empty": "No finished combats have been timed yet. Times are saved when an encounter is deleted.",
  "CFUTIL.TurnTimes.Character": "Character",
  "CFUTIL.TurnTimes.GM": "GM",
  "CFUTIL.TurnTimes.When": "When",
  "CFUTIL.TurnTimes.Scene": "Scene",
  "CFUTIL.TurnTimes.Round": "Round",
  "CFUTIL.TurnTimes.Rounds": "Rounds",
  "CFUTIL.TurnTimes.Creature": "Creature",
  "CFUTIL.TurnTimes.Duration": "Time",
  "CFUTIL.TurnTimes.Turns": "Turns",
  "CFUTIL.TurnTimes.Surge": "Surge",
  "CFUTIL.TurnTimes.SurgeYes": "Yes",
  "CFUTIL.TurnTimes.Severity": "Severity",
  "CFUTIL.TurnTimes.SeverityHeader": "Time after a surge, by severity",
  "CFUTIL.TurnTimes.AfterSurge": "After surge",
  "CFUTIL.TurnTimes.SpellLevel": "Spell level",
  "CFUTIL.TurnTimes.CasterLevel": "Caster level",
  "CFUTIL.TurnTimes.Col.name": "Who",
  "CFUTIL.TurnTimes.Col.kind": "Kind",
  "CFUTIL.TurnTimes.Col.turns": "Turns",
  "CFUTIL.TurnTimes.Col.surgeTurns": "Surges",
  "CFUTIL.TurnTimes.Col.averageMs": "Average",
  "CFUTIL.TurnTimes.Col.averageSurgeMs": "After surge",
  "CFUTIL.TurnTimes.Col.averageSeverity": "Severity",
  "CFUTIL.TurnTimes.Col.averageSpell": "Spell lvl",
  "CFUTIL.TurnTimes.Col.averageCaster": "Caster lvl",
  "CFUTIL.TurnTimes.Col.longestMs": "Longest",
  "CFUTIL.TurnTimes.Col.combatCount": "Combats",
  "CFUTIL.TurnTimes.SurgeFilter.all": "All turns",
  "CFUTIL.TurnTimes.SurgeFilter.surge": "Surge turns",
  "CFUTIL.TurnTimes.SurgeFilter.clear": "No surge",
  "CFUTIL.RollStats.Timeframe": "Timeframe",
  "CFUTIL.RollStats.From": "From",
  "CFUTIL.RollStats.To": "To",
  "CFUTIL.RollStats.SpecificDate": "Specific date",
  "CFUTIL.RollStats.Refresh": "Refresh",
  "CFUTIL.RollStats.ClearYes": "Delete",
  "CFUTIL.RollStats.Preset.all": "All time",
  "CFUTIL.RollStats.Preset.today": "Today",
  "CFUTIL.RollStats.Preset.yesterday": "Yesterday",
  "CFUTIL.RollStats.Preset.7d": "Last 7 days",
  "CFUTIL.RollStats.Preset.30d": "Last 30 days",
  "CFUTIL.RollStats.Preset.date": "Specific date",
  "CFUTIL.RollStats.Preset.custom": "Custom range",
  "CFUTIL.RollStats.Since": "Since {date}",
  "CFUTIL.RollStats.Until": "Until {date}",
};

/** Use the translation when it loaded; otherwise the English label. */
function text(key, data) {
  const fallback = TEXT[key] ?? key;
  const localized = data ? game.i18n.format(key, data) : game.i18n.localize(key);
  const value = !localized || localized === key ? fallback : localized;
  if (!data) return value;
  return value.replace(/\{(\w+)\}/g, (_, name) => data[name] ?? "");
}

let instance = null;

export function openTurnTimes() {
  if (!game.user?.isGM) return null;
  instance ??= new TurnTimesApp();
  return instance.render({ force: true });
}

export class TurnTimesApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "cf-turn-times",
    classes: ["critical-fail-pf1e-utilities", "cf-turn-times", "cf-roll-stats"],
    tag: "div",
    window: {
      title: "Combat Turn Times",
      icon: "fa-solid fa-stopwatch",
      resizable: true,
      contentClasses: ["standard-form"],
    },
    position: { width: 960, height: 760 },
    actions: {
      refresh: TurnTimesApp.#onRefresh,
      clear: TurnTimesApp.#onClear,
      removeCombat: TurnTimesApp.#onRemoveCombat,
    },
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/turn-times.hbs`,
      scrollable: [".cf-rs-scroll"],
    },
  };

  filter = { preset: "all", from: "", to: "", date: "", surge: "all" };
  sort = { key: "averageMs", dir: -1 };
  search = "";
  selectedKey = "";
  #hookId = null;

  async _prepareContext() {
    const range = rangeFromFilter(this.filter);
    const store = getStoreData();
    const combats = store.combats.filter((combat) => inCombatRange(combat, range));
    let turns = turnsInRange(combats, { from: null, to: null });
    if (this.filter.surge === "surge") turns = turns.filter((turn) => turn.surges?.length);
    if (this.filter.surge === "clear") turns = turns.filter((turn) => !turn.surges?.length);
    const people = sortPeople(summarizePeople(turns), this.sort);
    const selected = people.find((row) => row.key === this.selectedKey) ?? null;
    const selectedTurns = selected
      ? turns
        .filter((turn) => `${turn.kind}:${turn.whoId || turn.whoName}` === selected.key)
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 200)
        .map((turn) => ({
          when: new Date(turn.ts).toLocaleString(),
          scene: turn.combat?.sceneName || "—",
          round: turn.round || "—",
          name: turn.name,
          duration: formatDuration(turn.ms),
          surged: Boolean(turn.surges?.length),
          severity: turn.surges?.[0]?.severityLabel || "—",
          spell: formatLevel(turn.surges?.[0]?.spellLevel),
          caster: formatLevel(turn.surges?.[0]?.casterLevel),
          after: turn.surgeMs == null ? "—" : formatDuration(turn.surgeMs),
        }))
      : [];

    return {
      filter: this.filter,
      search: this.search,
      labels: {
        timeframe: text("CFUTIL.RollStats.Timeframe"),
        from: text("CFUTIL.RollStats.From"),
        to: text("CFUTIL.RollStats.To"),
        date: text("CFUTIL.RollStats.SpecificDate"),
        surge: text("CFUTIL.TurnTimes.Surge"),
        search: text("CFUTIL.TurnTimes.Search"),
        searchPlaceholder: text("CFUTIL.TurnTimes.SearchPlaceholder"),
        refresh: text("CFUTIL.RollStats.Refresh"),
        clear: text("CFUTIL.TurnTimes.Clear"),
        summary: `${text("CFUTIL.TurnTimes.CombatCount", { count: combats.length })} · ${text("CFUTIL.TurnTimes.TurnCount", { count: turns.length })}`,
        people: text("CFUTIL.TurnTimes.PeopleHeader"),
        click: text("CFUTIL.TurnTimes.ClickHint"),
        severityHeader: text("CFUTIL.TurnTimes.SeverityHeader"),
        severity: text("CFUTIL.TurnTimes.Severity"),
        turns: text("CFUTIL.TurnTimes.Turns"),
        after: text("CFUTIL.TurnTimes.AfterSurge"),
        spell: text("CFUTIL.TurnTimes.SpellLevel"),
        caster: text("CFUTIL.TurnTimes.CasterLevel"),
        chart: text("CFUTIL.TurnTimes.ChartHeader"),
        when: text("CFUTIL.TurnTimes.When"),
        scene: text("CFUTIL.TurnTimes.Scene"),
        round: text("CFUTIL.TurnTimes.Round"),
        rounds: text("CFUTIL.TurnTimes.Rounds"),
        creature: text("CFUTIL.TurnTimes.Creature"),
        duration: text("CFUTIL.TurnTimes.Duration"),
        surgeYes: text("CFUTIL.TurnTimes.SurgeYes"),
        combats: text("CFUTIL.TurnTimes.CombatsHeader"),
        remove: text("CFUTIL.TurnTimes.Remove"),
        removeHint: text("CFUTIL.TurnTimes.RemoveHint"),
        who: text("CFUTIL.TurnTimes.Who"),
        empty: text("CFUTIL.TurnTimes.Empty"),
      },
      presets: PRESETS.map((value) => ({
        value,
        label: text(`CFUTIL.RollStats.Preset.${value}`),
        selected: value === this.filter.preset,
      })),
      customEnabled: this.filter.preset === "custom",
      surgeFilters: ["all", "surge", "clear"].map((value) => ({
        value,
        label: text(`CFUTIL.TurnTimes.SurgeFilter.${value}`),
        selected: value === this.filter.surge,
      })),
      rangeLabel: describeRange(range),
      hasRows: people.length > 0,
      combatCount: combats.length,
      turnCount: turns.length,
      columns: COLUMNS.map((column) => ({
        key: column.key,
        label: text(`CFUTIL.TurnTimes.Col.${column.key}`),
        active: column.key === this.sort.key,
        desc: column.key === this.sort.key && this.sort.dir < 0,
      })),
      people: people.map((row) => ({
        ...row,
        searchName: row.name.toLowerCase(),
        selected: row.key === this.selectedKey,
        kindLabel: text(row.kind === "character" ? "CFUTIL.TurnTimes.Character" : "CFUTIL.TurnTimes.GM"),
        average: formatDuration(row.averageMs),
        total: formatDuration(row.totalMs),
        longest: formatDuration(row.longestMs),
        after: row.surgeTurns ? formatDuration(row.averageSurgeMs) : "—",
        severity: row.severityLabel || "—",
        spell: formatLevel(row.averageSpell),
        caster: formatLevel(row.averageCaster),
      })),
      severityRows: severitySummary(turns),
      chart: peopleChart(people),
      selected: selected ? {
        name: selected.name,
        kindLabel: text(selected.kind === "character" ? "CFUTIL.TurnTimes.Character" : "CFUTIL.TurnTimes.GM"),
        turns: selectedTurns,
        chart: durationChart(
          turns.filter((turn) => `${turn.kind}:${turn.whoId || turn.whoName}` === selected.key),
          this.filter.surge === "surge" ? "surgeMs" : "ms",
        ),
      } : null,
      combats: [...combats].sort((a, b) => b.endedAt - a.endedAt).map((combat) => ({
        id: combat.id,
        when: new Date(combat.endedAt).toLocaleString(),
        scene: combat.sceneName || "—",
        who: participantNames(combat).join(", ") || "—",
        rounds: combat.rounds,
        turns: combat.turns.length,
        duration: formatDuration(combat.turns.reduce((sum, turn) => sum + (Number(turn.ms) || 0), 0)),
      })),
    };
  }

  _onRender() {
    const root = this.element;
    for (const input of root.querySelectorAll("[data-filter]")) {
      input.addEventListener("change", (event) => this.#onFilterChange(event));
    }
    for (const header of root.querySelectorAll("th[data-sort-key]")) {
      header.addEventListener("click", (event) => this.#onSort(event));
    }
    for (const row of root.querySelectorAll("tr[data-person]")) {
      row.addEventListener("click", () => {
        const key = row.dataset.person;
        this.selectedKey = this.selectedKey === key ? "" : key;
        this.render();
      });
    }
    const search = root.querySelector("[data-search]");
    if (search) {
      search.value = this.search;
      search.addEventListener("input", () => {
        this.search = search.value;
        this.#applySearch();
      });
    }
    this.#applySearch();
    if (this.selectedKey) root.querySelector(".cf-tt-detail")?.scrollIntoView({ block: "nearest" });
  }

  _onFirstRender() {
    this.#hookId = Hooks.on("updateSetting", (setting) => {
      if (setting?.key === `${MODULE_ID}.${TURN_TIMES_SETTING}` && this.rendered) this.render();
    });
  }

  _onClose() {
    if (this.#hookId != null) Hooks.off("updateSetting", this.#hookId);
    this.#hookId = null;
    instance = null;
  }

  #applySearch() {
    const query = this.search.trim().toLowerCase();
    for (const row of this.element.querySelectorAll("tr[data-search-name]")) {
      row.hidden = Boolean(query) && !row.dataset.searchName.includes(query);
    }
  }

  #onSort(event) {
    const key = event.currentTarget.dataset.sortKey;
    if (!key) return;
    if (this.sort.key === key) this.sort.dir = -this.sort.dir;
    else {
      this.sort.key = key;
      this.sort.dir = key === "name" ? 1 : -1;
    }
    this.render();
  }

  #onFilterChange(event) {
    const input = event.currentTarget;
    const key = input.dataset.filter;
    const value = input.value;
    if (key === "preset") {
      this.filter.preset = value;
      if (value === "custom" && !this.filter.from && !this.filter.to) {
        this.filter.from = toDateInput(new Date());
        this.filter.to = toDateInput(new Date());
      }
      if (value !== "date") this.filter.date = "";
    } else if (key === "date") {
      this.filter.date = value;
      this.filter.preset = value ? "date" : "all";
    } else if (key === "from" || key === "to") {
      this.filter[key] = value;
      this.filter.preset = "custom";
      this.filter.date = "";
    } else if (key === "surge") {
      this.filter.surge = value;
    }
    this.render();
  }

  static #onRefresh() {
    this.render();
  }

  static async #onClear() {
    if (!game.user.isGM) return;
    const confirmed = await DialogV2.confirm({
      window: { title: text("CFUTIL.TurnTimes.ClearTitle") },
      content: `<p>${text("CFUTIL.TurnTimes.ClearConfirm")}</p>`,
      yes: { label: text("CFUTIL.RollStats.ClearYes"), icon: "fa-solid fa-trash" },
      no: { label: game.i18n.localize("Cancel") },
      rejectClose: false,
    });
    if (!confirmed) return;
    await clearStore();
    this.render();
  }

  static async #onRemoveCombat(_event, target) {
    if (!game.user.isGM) return;
    const id = target?.dataset?.combatId;
    if (!id) return;
    const combat = getStoreData().combats.find((entry) => entry.id === id);
    if (!combat) return;
    const when = foundry.utils.escapeHTML(new Date(combat.endedAt).toLocaleString());
    const scene = foundry.utils.escapeHTML(combat.sceneName || "—");
    const who = foundry.utils.escapeHTML(participantNames(combat).join(", ") || "—");
    const confirmed = await DialogV2.confirm({
      window: { title: text("CFUTIL.TurnTimes.RemoveTitle") },
      content: `<p>${text("CFUTIL.TurnTimes.RemoveConfirm")}</p><p><strong>${when}</strong><br>${scene}<br>${who}</p>`,
      yes: { label: text("CFUTIL.TurnTimes.Remove"), icon: "fa-solid fa-trash" },
      no: { label: game.i18n.localize("Cancel") },
      rejectClose: false,
    });
    if (!confirmed) return;
    await removeCombat(id);
    this.render();
  }
}

function participantNames(combat) {
  const names = [];
  for (const turn of combat.turns || []) {
    const name = turn.whoName || turn.name;
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

function formatLevel(value) {
  if (!Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function severitySummary(turns) {
  const groups = new Map();
  for (const turn of turns) {
    const surge = turn.surges?.[0];
    if (!surge) continue;
    const label = surge.severityLabel || surge.severity || "Surge";
    const row = groups.get(label) ?? { label, turns: 0, ms: 0, spell: 0, spellN: 0, caster: 0, casterN: 0, total: 0 };
    row.turns += 1;
    row.ms += Number(turn.surgeMs) || 0;
    row.total += Number(surge.severityTotal) || 0;
    if (Number.isFinite(surge.spellLevel)) {
      row.spell += surge.spellLevel;
      row.spellN += 1;
    }
    if (Number.isFinite(surge.casterLevel)) {
      row.caster += surge.casterLevel;
      row.casterN += 1;
    }
    groups.set(label, row);
  }
  return [...groups.values()]
    .sort((a, b) => b.total / b.turns - a.total / a.turns)
    .map((row) => ({
      label: row.label,
      turns: row.turns,
      after: formatDuration(row.ms / row.turns),
      spell: formatLevel(row.spellN ? row.spell / row.spellN : null),
      caster: formatLevel(row.casterN ? row.caster / row.casterN : null),
    }));
}

function inCombatRange(combat, range) {
  const ts = combat.endedAt || combat.startedAt;
  if (range.from != null && ts < range.from) return false;
  if (range.to != null && ts > range.to) return false;
  return true;
}

function sortPeople(rows, sort) {
  const column = COLUMNS.find((entry) => entry.key === sort.key) ?? COLUMNS[0];
  const dir = sort.dir < 0 ? -1 : 1;
  return [...rows].sort((a, b) => {
    const va = column.pick(a);
    const vb = column.pick(b);
    let result = typeof va === "string" || typeof vb === "string"
      ? String(va).localeCompare(String(vb))
      : (Number(va) || 0) - (Number(vb) || 0);
    if (result === 0 && column.key !== "name") result = a.name.localeCompare(b.name);
    return result * dir;
  });
}

function peopleChart(rows) {
  const ranked = [...rows].sort((a, b) => b.averageMs - a.averageMs).slice(0, 12);
  const max = Math.max(1, ...ranked.map((row) => row.averageMs));
  return ranked.map((row) => ({
    name: row.name,
    label: formatDuration(row.averageMs),
    widthPct: ((row.averageMs / max) * 100).toFixed(1),
    cls: row.kind === "gm" ? "gm" : "character",
  }));
}

function describeRange(range) {
  const format = (ts) => new Date(ts).toLocaleDateString();
  if (range.from == null && range.to == null) return text("CFUTIL.RollStats.Preset.all");
  if (range.from != null && range.to != null) {
    const from = format(range.from);
    const to = format(range.to);
    return from === to ? from : `${from} – ${to}`;
  }
  if (range.from != null) return text("CFUTIL.RollStats.Since", { date: format(range.from) });
  return text("CFUTIL.RollStats.Until", { date: format(range.to) });
}
