/** New sort_order values after moving one entry up or down: the list is
 * renumbered 0..n-1 in its new order and only entries whose number changes
 * are returned. (Swapping two sort_order values, as the app does, does
 * nothing when they're equal, which older rows can be.) */
export function reorderUpdates<T extends { id: string; sort_order: number }>(
  list: T[],
  id: string,
  direction: -1 | 1
): { id: string; sort_order: number }[] {
  const index = list.findIndex((x) => x.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= list.length) return [];
  const next = [...list];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next.flatMap((x, i) => (x.sort_order === i ? [] : [{ id: x.id, sort_order: i }]));
}
