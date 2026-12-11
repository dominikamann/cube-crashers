/**
 * The winter season: from the first of December to Epiphany (6 January). In it the Tower Run now and then goes
 * through Winter Wonderland, and now and then Knecht Ruprecht is the boss of a boss floor (see runFloors and
 * runBosses). Outside it every run is just as it always was.
 */
export const WINTER_RUN = {
  /** how often a run in the season goes through the village (in place of one of the floors of nests) */
  floorChance: 0.25,
  /** how often Knecht Ruprecht is the boss of one of its boss floors */
  bossChance: 0.25,
};

/** whether a day (YYYY-MM-DD) is in the winter season: 1 December to 6 January */
export function isWinterSeason(day: string): boolean {
  const month = Number(day.slice(5, 7)), date = Number(day.slice(8, 10));
  return month === 12 || (month === 1 && date <= 6);
}

/** the day of a moment on this computer's own calendar, as YYYY-MM-DD */
export function localDay(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
