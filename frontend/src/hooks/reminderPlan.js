export function reminderPlan(tasks, owner) {
  const items = new Map();
  for (const task of tasks) {
    if (task.completed || task.reminded || !task.reminder) continue;
    const at = Date.parse(task.reminderInstant || task.reminder);
    if (!Number.isFinite(at)) continue;
    const key = JSON.stringify([owner, task.id, at]);
    items.set(key, { key, at, title: task.title });
  }
  return [...items.values()].sort((a, b) => a.at - b.at);
}

export async function deliverDue(items, now, storage, show) {
  for (const item of items) {
    if (item.at > now) break;
    const marker = "taskly.alert." + item.key;
    if (storage.getItem(marker)) continue;
    await show(item);
    storage.setItem(marker, "1");
  }
}
