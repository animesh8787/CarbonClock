/** Same ladder as the server (pointsService BADGE_TIERS). */
export const TIERS = [
  { key: "seedling", label: "Seedling", at: 0 },
  { key: "eco_starter", label: "Eco Starter", at: 100 },
  { key: "green_warrior", label: "Green Warrior", at: 300 },
  { key: "climate_hero", label: "Climate Hero", at: 700 },
  { key: "planet_saver", label: "Planet Saver", at: 1500 },
];
export const tierRank = (key) => Math.max(0, TIERS.findIndex((t) => t.key === key));
export const tierProgress = (points = 0) => {
  let i = 0;
  TIERS.forEach((t, k) => { if (points >= t.at) i = k; });
  const cur = TIERS[i], next = TIERS[i + 1];
  if (!next) return { cur, next: null, pct: 100, toGo: 0, index: i };
  return { cur, next, index: i, toGo: next.at - points, pct: Math.round(((points - cur.at) / (next.at - cur.at)) * 100) };
};
