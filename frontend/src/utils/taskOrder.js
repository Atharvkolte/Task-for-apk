const limit = 2147483647;

// Zero is the default for newly created tasks. Keep those in creation order at the end.
export function taskOrder(a, b) {
  return (a.position || limit + 1) - (b.position || limit + 1) || a.createdAt - b.createdAt;
}

export function movePositions(tasks, id, target) {
  const moving = tasks.find(t => t.id === id);
  if (!moving || id === target) return new Map();
  const rows = tasks.filter(t => t.completed === moving.completed).sort(taskOrder);
  const from = rows.indexOf(moving);
  const to = rows.findIndex(t => t.id === target);
  if (to < 0) return new Map();
  rows.splice(from, 1);
  rows.splice(to, 0, moving);
  const prev = rows[to - 1];
  const next = rows[to + 1];
  const low = prev?.position || 0;
  const high = next?.position || limit + 1;
  // Usually just the moved task needs a write. Space out tied or unranked rows.
  if ((!prev || low) && high - low > 1) {
    return new Map([[id, next?.position ? Math.floor((low + high) / 2) : Math.min(low + 1024, limit)]]);
  }
  const step = Math.floor(limit / (rows.length + 1));
  const changes = new Map();
  rows.forEach((row, i) => {
    const position = step * (i + 1);
    if (row.position !== position) changes.set(row.id, position);
  });
  return changes;
}
