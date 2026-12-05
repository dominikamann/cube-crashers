/**
 * The next weapon one way or the other (mouse wheel, the bumpers): the weapons in their slots and then the special
 * weapon, if one has one, round and round. -1 is the special weapon, as the slot of a 'select'. (Its own key, Q or Y,
 * picks it straight away besides.)
 */
export function cycleSlot(p: { selected: number; weapons: unknown[]; rare: unknown; rareSelected: boolean }, step: number): number {
  const n = p.weapons.length, ring = n + (p.rare ? 1 : 0);
  if (ring === 0) return p.selected;
  const at = p.rare && p.rareSelected ? n : p.selected;
  const next = (((at + step) % ring) + ring) % ring;
  return next === n ? -1 : next;
}
