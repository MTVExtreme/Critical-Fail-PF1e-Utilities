import { inRange } from "../rollstats/stats.mjs";

/**
 * @param {number} ms
 * @returns {string}
 */
export function formatDuration(ms) {
  const sec = Math.max(0, Math.round(Number(ms) / 1000));
  const minutes = Math.floor(sec / 60);
  const seconds = sec % 60;
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${minutes % 60}m`;
  }
  if (minutes) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}

/**
 * @param {{ turns: object[], endedAt: number, startedAt: number }[]} combats
 * @param {{ from: number|null, to: number|null }} range
 */
export function turnsInRange(combats, range) {
  const out = [];
  for (const combat of combats) {
    if (!inRange(combat.endedAt || combat.startedAt, range)) continue;
    for (const turn of combat.turns) {
      out.push({ ...turn, combat });
    }
  }
  return out;
}

/**
 * One row per character, or per GM for NPC turns.
 * @param {ReturnType<typeof turnsInRange>} turns
 */
export function summarizePeople(turns) {
  /** @type {Map<string, object>} */
  const rows = new Map();
  for (const turn of turns) {
    const key = `${turn.kind}:${turn.whoId || turn.whoName}`;
    const row = rows.get(key) ?? {
      key,
      kind: turn.kind,
      whoId: turn.whoId,
      name: turn.whoName || turn.name || "Unknown",
      turns: 0,
      totalMs: 0,
      longestMs: 0,
      surgeTurns: 0,
      surgeMs: 0,
      severityTotal: 0,
      spellLevel: 0,
      spellTurns: 0,
      casterLevel: 0,
      casterTurns: 0,
      severities: new Map(),
      combats: new Set(),
    };
    row.turns += 1;
    row.totalMs += Number(turn.ms) || 0;
    row.longestMs = Math.max(row.longestMs, Number(turn.ms) || 0);
    const surge = turn.surges?.[0];
    if (surge) {
      row.surgeTurns += 1;
      row.surgeMs += Number(turn.surgeMs) || 0;
      if (Number.isFinite(surge.severityTotal)) row.severityTotal += surge.severityTotal;
      const label = surge.severityLabel || surge.severity || "";
      if (label) row.severities.set(label, (row.severities.get(label) || 0) + 1);
      if (Number.isFinite(surge.spellLevel)) {
        row.spellLevel += surge.spellLevel;
        row.spellTurns += 1;
      }
      if (Number.isFinite(surge.casterLevel)) {
        row.casterLevel += surge.casterLevel;
        row.casterTurns += 1;
      }
    }
    if (turn.combat?.id) row.combats.add(turn.combat.id);
    if (turn.whoName) row.name = turn.whoName;
    rows.set(key, row);
  }
  return [...rows.values()].map((row) => ({
    ...row,
    combatCount: row.combats.size,
    averageMs: row.turns ? row.totalMs / row.turns : 0,
    averageSurgeMs: row.surgeTurns ? row.surgeMs / row.surgeTurns : 0,
    averageSeverity: row.surgeTurns ? row.severityTotal / row.surgeTurns : 0,
    averageSpell: row.spellTurns ? row.spellLevel / row.spellTurns : null,
    averageCaster: row.casterTurns ? row.casterLevel / row.casterTurns : null,
    severityLabel: [...row.severities.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "",
  }));
}

/** Duration buckets for the selected person's bar chart. */
export const DURATION_BUCKETS = [
  { id: "15", label: "<15s", max: 15000 },
  { id: "30", label: "15–30s", max: 30000 },
  { id: "60", label: "30–60s", max: 60000 },
  { id: "120", label: "1–2m", max: 120000 },
  { id: "300", label: "2–5m", max: 300000 },
  { id: "more", label: "5m+", max: Infinity },
];

/**
 * @param {Array<{ ms: number }>} turns
 */
export function durationChart(turns, field = "ms") {
  const counts = DURATION_BUCKETS.map(() => 0);
  for (const turn of turns) {
    const ms = Number(turn[field]);
    if (!Number.isFinite(ms)) continue;
    const index = DURATION_BUCKETS.findIndex((bucket) => ms < bucket.max);
    counts[index < 0 ? counts.length - 1 : index] += 1;
  }
  const max = Math.max(1, ...counts);
  const total = counts.reduce((sum, n) => sum + n, 0);
  return {
    total,
    bars: DURATION_BUCKETS.map((bucket, index) => ({
      label: bucket.label,
      count: counts[index],
      heightPct: ((counts[index] / max) * 100).toFixed(1),
      tooltip: `${bucket.label}: ${counts[index]}`,
    })),
  };
}
