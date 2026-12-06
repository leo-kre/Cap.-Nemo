// Areas of a change set (the fresh-start tip counts them).

/** Areas that only accompany another area (a test or doc for the same change). */
export const COMPANIONS = new Set(['tests', 'docs'])

export function countedAreas(areas: Iterable<string>): string[] {
  const all = [...new Set(areas)]
  const main = all.filter(a => !COMPANIONS.has(a))
  return main.length > 0 ? main : all
}
