import { guestServices, localServices } from "../api/api.js";
import * as guest from "../api/database.js";
import { accountClient } from "../api/client.js";
import { persistence } from "./persistence.js";
import {
  counts,
  empty,
  keyOf,
  mappedId,
  migrate,
  put,
  snapshot,
  tables,
} from "./records.js";

const same = (a, b) => a.id === b.id && a.entity === b.entity;

export function batch(state) {
  const first = new Map();
  for (const op of state.queue) {
    const key = keyOf(op.entity, op.id);
    if (!first.has(key)) first.set(key, op);
  }
  const ops = Array.from(first.values());
  const order = (op) => {
    // Release task links before moving pages to Trash.
    if (op.entity === "pages" && op.data?.trash_id) return 10;
    return op.data ? tables.indexOf(op.entity) : 8 - tables.indexOf(op.entity);
  };
  const selected = ops.sort((a, b) => order(a) - order(b)).slice(0, 50);
  // Keep attachment-heavy pushes small while retaining dependency order.
  let size = 0;
  const chunk = [];
  for (const op of selected) {
    size += JSON.stringify(op).length;
    if (chunk.length && size > 1200000) break;
    chunk.push(op);
  }
  return chunk.map((op) => {
    op.sent = true;
    const copy = { ...op };
    delete copy.sent;
    return copy;
  });
}

export function acknowledge(state, results) {
  for (const result of results) {
    const op = state.queue.find(
      (item) => item.operation_id === result.operation_id,
    );
    if (!op) continue;
    const key = keyOf(op.entity, op.id);
    if (result.status === "ok") {
      state.versions[key] = result.version;
      state.queue = state.queue.filter((item) => item !== op);
      for (const next of state.queue)
        if (same(next, op)) next.base = result.version;
    } else {
      const local = state[op.entity].find((row) => row.id === op.id) || null;
      state.conflicts[key] = {
        entity: op.entity,
        id: op.id,
        local,
        reason: result.status,
        alternate: result.alternate,
      };
      state.queue = state.queue.filter((item) => !same(item, op));
      state.cursor = 0;
    }
  }
}

export function merge(state, response) {
  for (const change of response.changes) {
    const { entity, id, data, version } = change;
    const key = keyOf(entity, id);
    const conflict =
      state.conflicts[key] ||
      Object.values(state.conflicts).find(
        (c) => c.alternate === id && c.entity === entity,
      );
    if (conflict) {
      if (
        entity === "lists" &&
        data &&
        conflict.reason === "conflict" &&
        conflict.local &&
        conflict.local.name === data.name &&
        conflict.local.position === data.position
      ) {
        delete state.conflicts[key];
        state.versions[key] = version;
        put(state, entity, id, data, false);
        continue;
      }
      conflict.remote = data;
      conflict.version = version;
      continue;
    }
    if (
      state.queue.some((op) => same(op, change)) ||
      state.versions[key] > version
    )
      continue;
    state.versions[key] = version;
    put(state, entity, id, data, false);
  }
  if (response.reset) {
    for (const c of Object.values(state.conflicts)) {
      if (c.remote === undefined) c.remote = null;
    }
  }
  state.cursor = response.cursor;
}

export function resolve(state, key, mine) {
  const c = state.conflicts[key];
  if (
    !c ||
    c.remote === undefined ||
    (mine && (!c.remote || c.reason !== "conflict"))
  )
    return;
  const id = c.alternate || c.id;
  state.archive.push(c);
  delete state.conflicts[key];
  if (c.alternate) put(state, c.entity, c.id, null, false);
  state.versions[keyOf(c.entity, id)] = c.version || 0;
  const row = mine ? c.local : c.remote;
  put(state, c.entity, id, row ? { ...row, id } : null, mine);
}

export function syncEngine(owner, expire) {
  const api = accountClient(owner, expire);
  const legacy = guest.accountDatabase(owner);
  let storage,
    defaultId,
    preview,
    active = false,
    running = false,
    timer,
    retries = 0;
  let tail = Promise.resolve();
  const listeners = new Set(),
    readers = new Set();
  let status = {
    pending: 0,
    conflicts: {},
    message: "Preparing local records…",
  };
  const emit = (patch) => {
    status = { ...status, ...patch };
    listeners.forEach((fn) => fn());
  };
  const refresh = () =>
    readers.forEach((fn) => fn().catch((e) => emit({ message: e.message })));
  const locked = (kind, fn) =>
    navigator.locks
      ? navigator.locks.request("taskly." + kind + "." + owner, fn)
      : fn();
  function transaction(fn) {
    const run = tail.then(() =>
      locked("state", async () => {
        storage ||= await persistence(owner, legacy);
        defaultId ||= await mappedId(owner, "default", "My Tasks");
        let state = await storage.load();
        if (!state) {
          state = empty();
          await migrate(state, await snapshot(legacy), owner);
        }
        if (state.schema !== 1)
          throw new Error("Unsupported workspace version");
        if (!state.pages) {
          state.pages = [];
          state.cursor = 0;
        }
        const result = await fn(state);
        await storage.save(state);
        emit({
          pending: state.queue.length,
          conflicts: state.conflicts,
          imported: state.imported,
          skipped: state.skipped,
          archived: state.archive.length,
        });
        return result;
      }),
    );
    tail = run.catch(() => {});
    return run;
  }

  function schedule(ms = 800) {
    clearTimeout(timer);
    if (active) timer = setTimeout(sync, ms);
  }
  async function sync() {
    if (!active || running) return;
    clearTimeout(timer);
    running = true;
    emit({ message: "Syncing…" });
    try {
      await locked("network", async () => {
        if (!active) return;
        const operations = await transaction(batch);
        if (operations.length) {
          const { results } = await api("/sync/push", "POST", { operations });
          await transaction((state) => acknowledge(state, results));
        }
        if (!active) return;
        const cursor = await transaction((state) => state.cursor);
        const response = await api("/sync/pull?pages=true&cursor=" + cursor);
        await transaction((state) => merge(state, response));
        if (active && response.changes.length) refresh();
      });
      retries = 0;
      emit({ message: status.pending ? "Changes pending" : "Sync complete" });
      if (status.pending) schedule(300);
      else if (!document.hidden) schedule(60000);
    } catch {
      emit({ message: "Sync failed. Changes stay on this device. Retrying…" });
      schedule(Math.min(60000, 2000 * 2 ** retries++));
    } finally {
      running = false;
    }
  }

  const wrap = (group) =>
    Object.fromEntries(
      Object.keys(guestServices[group]).map((method) => [
        method,
        async (...args) => {
          const value = await transaction((state) =>
            localServices({
              defaultId: state.versions[keyOf("lists", defaultId)]
                ? undefined
                : defaultId,
              sync: true,
              readAll: async (table) => structuredClone(state[table]),
              writeRecord: async (table, row) => put(state, table, row.id, row),
              removeRecord: async (table, id) => put(state, table, id, null),
            })[group][method](...args),
          );
          if (status.pending && !running) schedule();
          return value;
        },
      ]),
    );

  async function inspect(force = false) {
    if (status.imported || (status.skipped && !force)) return;
    preview = await snapshot(guest);
    const summary = counts(preview);
    if (
      force ||
      summary.tasks ||
      summary.habits ||
      summary.pages ||
      summary.entries ||
      summary.lists > 1 ||
      (summary.lists && preview.lists[0].name !== "My Tasks")
    )
      emit({ preview: summary });
  }
  function foreground() {
    if (!document.hidden) sync();
  }
  const engine = {
    todoAPI: wrap("todoAPI"),
    notesAPI: wrap("notesAPI"),
    habitAPI: wrap("habitAPI"),
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    listen: (fn) => {
      readers.add(fn);
      return () => readers.delete(fn);
    },
    status: () => status,
    sync,
    start() {
      active = true;
      transaction(() => {})
        .then(() => inspect())
        .catch((e) => emit({ message: e.message }))
        .finally(sync);
      window.addEventListener("online", sync);
      document.addEventListener("visibilitychange", foreground);
      return () => {
        active = false;
        clearTimeout(timer);
        window.removeEventListener("online", sync);
        document.removeEventListener("visibilitychange", foreground);
      };
    },
    inspect: () => inspect(true),
    async importGuest(skip) {
      await transaction(async (state) => {
        if (skip) state.skipped = true;
        else await migrate(state, preview, owner, true);
      });
      emit({ preview: null });
      if (!skip) {
        refresh();
        schedule();
      }
    },
    async resolve(key, mine) {
      await transaction((state) => resolve(state, key, mine));
      refresh();
      schedule();
    },
    exportWorkspace: () => transaction(state => structuredClone(state)),
    checkDeletion: () => transaction(state => {
      if (state.queue.length || Object.keys(state.conflicts).length) {
        throw new Error("Sync pending changes and resolve conflicts before deleting your account.");
      }
    }),
    exportCopies: () =>
      transaction((state) => ({
        archive: state.archive,
        conflicts: state.conflicts,
        guestBackup: state.guestBackup,
      })),
  };
  return engine;
}
