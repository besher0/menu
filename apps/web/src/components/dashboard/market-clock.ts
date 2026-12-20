// Use the restaurant clock even when the editor is travelling. Reject gaps and
// ambiguous local times instead of silently shifting a daylight-saving boundary.
export function wallInstant(value: string, timeZone: string) {
  const approx = Date.parse(value + ":00Z");
  if (!Number.isFinite(approx)) return null;
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone, year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23"
  });
  const wall = (time:number) => formatter.format(time).replace(" ", "T");
  const matches = new Set<number>();
  for (const sample of [approx-86400000, approx, approx+86400000]) {
    const utc = approx + sample - Date.parse(wall(sample) + ":00Z");
    if (Number.isFinite(utc) && wall(utc) === value) matches.add(utc);
  }
  return matches.size === 1 ? [...matches][0] : null;
}
