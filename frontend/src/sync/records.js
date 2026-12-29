import { remapLinks } from "../pages/noteTools.js";

export const tables = ["lists", "habits", "pages", "tasks", "entries"];
const fields = {
  pages: ["title", "icon", "body", "source_key", "parent_id", "trash_id", "favorite", "position"],
  lists: ["name", "position"],
  tasks: [
    "title",
    "list_id",
    "note_page_id",
    "description",
    "completed",
    "starred",
    "priority",
    "position",
    "due_date",
    "start_time",
    "end_time",
    "timezone",
    "duration_minutes",
    "repeat",
    "reminder_at",
    "reminded",
  ],
  habits: ["name", "emoji", "color", "type", "target", "unit", "schedule"],
  entries: ["habit_id", "entry_date", "value", "note"],
};
export const keyOf = (entity, id) => entity + "/" + id;
export const empty = () => ({
  schema: 1,
  pages: [],
  lists: [],
  habits: [],
  tasks: [],
  entries: [],
  queue: [],
  versions: {},
  conflicts: {},
  archive: [],
  cursor: 0,
  imported: false,
  skipped: false,
});

export function payload(entity, row) {
  const data = Object.fromEntries(
    fields[entity].filter((k) => row[k] !== undefined).map((k) => [k, row[k]]),
  );
  if (entity === "tasks") {
    data.subtasks = (row.subtasks || []).map(
      ({ id, title, position, done }, index) => ({
        id,
        title,
        position: position ?? index,
        done: done ?? false,
      }),
    );
    if (!data.reminder_at) data.reminded = false;
  }
  return data;
}

export function enqueue(state, entity, id, row) {
  const key = keyOf(entity, id);
  const conflict = state.conflicts[key];
  if (conflict) {
    conflict.local = row;
    return;
  }
  const prior = state.queue.findLast(
    (op) => op.entity === entity && op.id === id,
  );
  if (prior && !prior.sent) {
    state.queue.splice(state.queue.indexOf(prior), 1);
    if (
      !row &&
      !prior.base &&
      !state.queue.some((op) => op.entity === entity && op.id === id)
    )
      return;
  }
  state.queue.push({
    operation_id: crypto.randomUUID(),
    entity,
    id,
    base: state.versions[key] || 0,
    data: row ? payload(entity, row) : null,
    created_at: row?.created_at || null,
  });
}

export function put(state, entity, id, row, dirty = true) {
  const index = state[entity].findIndex((r) => r.id === id);
  if (index >= 0) state[entity].splice(index, 1, ...(row ? [row] : []));
  else if (row) state[entity].push(row);
  if (dirty) enqueue(state, entity, id, row);
}

export async function snapshot(store) {
  const data = {};
  for (const entity of tables) {
    data[entity] = await store.readAll(entity);
    if (!Array.isArray(data[entity]))
      throw new Error("Invalid local data. Original records retained.");
  }
  return data;
}

export function counts(data) {
  return {
    ...Object.fromEntries(tables.map((t) => [t, data[t]?.length ?? 0])),
    subtasks: data.tasks.reduce((n, row) => n + (row.subtasks?.length || 0), 0),
  };
}

// Stable mappings allow retries after an interrupted migration. Namespace guest
// IDs by destination account so two users never share a server primary key.
export async function mappedId(owner, kind, value) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify([owner, kind, String(value)])),
    ),
  );
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, "$1-$2-$3-$4-$5");
}

export async function migrate(state, source, owner, guest = false) {
  if (guest && state.imported) return;
  const ids = {};
  const uuid = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
  const map = (type, id) =>
    !guest && uuid.test(id)
      ? String(id).toLowerCase()
      : mappedId(owner, (guest ? "guest:" : "legacy:") + type, id);
  const before = counts(state);
  const added = counts(source);
  for (const entity of tables) {
    ids[entity] = new Map();
    for (const old of source[entity] ?? []) {
      if (old.id == null || ids[entity].has(String(old.id)))
        throw new Error("Duplicate or missing record ID. Import stopped.");
      const row = structuredClone(old);
      row.id = await map(entity, old.id);
      if (state[entity].some((r) => r.id === row.id))
        throw new Error("Record already present. Import stopped.");
      ids[entity].set(String(old.id), row.id);
      if (entity === "tasks") {
        if (old.note_page_id)
          row.note_page_id = ids.pages.get(String(old.note_page_id)) ?? null;
        if (old.list_id != null) {
          row.list_id = ids.lists.get(String(old.list_id));
          if (!row.list_id)
            throw new Error("A task has no matching list. Import stopped.");
        }
        for (const child of row.subtasks || [])
          child.id = await map("subtask:" + old.id, child.id);
      }
      if (entity === "pages" && old.source_key) {
        const [type, key, extra] = old.source_key.split("/");
        if (type === "habit") row.source_key = "habit/" + await map("habits", key) + "/" + extra;
        if (type === "list") row.source_key = "list/" + await map("lists", key);
        if (type === "step") row.source_key = "step/" + await map("tasks", key) + "/" + await map("subtask:" + key, extra);
      }
      if (entity === "pages" && old.body)
        row.body = await remapLinks(old.body, id => map("pages", id), id => map("tasks", id));
      if (entity === "pages" && old.trash_id)
        row.trash_id = await map("trash", old.trash_id);
      if (entity === "pages" && old.parent_id)
        row.parent_id = await map("pages", old.parent_id);
      if (entity === "entries") {
        row.habit_id = ids.habits.get(String(old.habit_id));
        if (!row.habit_id)
          throw new Error("A log has no matching habit. Import stopped.");
      }
      put(state, entity, row.id, row);
    }
  }
  const after = counts(state);
  if (Object.keys(after).some((k) => after[k] !== before[k] + added[k]))
    throw new Error("Import counts did not match.");
  if (guest) {
    state.imported = true;
    state.guestBackup = source;
  }
}
