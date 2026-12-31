/** Resolve a widget's saved list against the current lists. */
export function resolveWidgetListId(requestedId, lists) {
  const selected = requestedId == null || requestedId === ""
    ? null
    : lists.find((list) => String(list.id) === String(requestedId));
  const myTasks = lists.find((list) => list.name?.trim().toLowerCase() === "my tasks");
  return selected?.id ?? myTasks?.id ?? null;
}
