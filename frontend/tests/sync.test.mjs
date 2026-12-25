import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

test("migration, interruption, replay, offline deletion and resolution", async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { empty, put, migrate, counts, keyOf } = await vite.ssrLoadModule(
    "/src/sync/records.js",
  );
  const { batch, acknowledge, merge, resolve } = await vite.ssrLoadModule(
    "/src/sync/engine.js",
  );
  const guest = {
    lists: [{ id: "a", name: "Home" }],
    tasks: [
      {
        id: "b",
        list_id: "a",
        title: "Learn",
        subtasks: [{ id: "s", title: "Start" }],
      },
    ],
    habits: [{ id: "h", name: "Study" }],
    entries: [
      { id: "h:2026-01-01", habit_id: "h", entry_date: "2026-01-01", value: 1 },
    ],
  };
  const owner = crypto.randomUUID();
  const committed = empty();
  const draft = structuredClone(committed);
  await assert.rejects(
    migrate(
      draft,
      { ...guest, entries: [{ id: "n", habit_id: "missing" }] },
      owner,
      true,
    ),
  );
  assert.equal(committed.queue.length, 0);
  await migrate(committed, guest, owner, true);
  await migrate(committed, guest, owner, true);
  assert.deepEqual(counts(committed), counts(guest));
  assert.deepEqual(guest, committed.guestBackup);
  assert.equal(committed.tasks[0].list_id, committed.lists[0].id);
  assert.equal(committed.entries[0].habit_id, committed.habits[0].id);
  const imported = empty();
  await migrate(imported, guest, owner, true);
  assert.deepEqual(imported.tasks, committed.tasks);
  const other = empty();
  await migrate(other, guest, crypto.randomUUID(), true);
  assert.notEqual(other.tasks[0].id, committed.tasks[0].id);
  const ops = batch(committed);
  assert.equal(ops.length, 4);
  const restarted = JSON.parse(JSON.stringify(committed));
  assert.deepEqual(batch(restarted), ops);
  const task = restarted.tasks[0];
  put(restarted, "tasks", task.id, { ...task, title: "Offline" });
  acknowledge(
    restarted,
    ops.map((o) => ({ ...o, status: "ok", version: 5 })),
  );
  assert.equal(restarted.queue[0].base, 5);
  const change = {
    entity: "tasks",
    id: task.id,
    version: 8,
    data: { ...task, title: "Remote" },
  };
  merge(restarted, { cursor: 8, changes: [change] });
  assert.equal(restarted.tasks[0].title, "Offline");
  acknowledge(restarted, [{ ...batch(restarted)[0], status: "conflict" }]);
  merge(restarted, { cursor: 8, changes: [change] });
  const key = keyOf("tasks", task.id);
  resolve(restarted, key, true);
  assert.equal(restarted.queue[0].base, 8);
  assert.equal(restarted.archive[0].remote.title, "Remote");
  put(restarted, "tasks", task.id, null);
  const deletion = batch(restarted)[0];
  assert.equal(deletion.data, null);
  assert.equal(deletion.base, 8);
  assert.equal(other.tasks.length, 1);
  acknowledge(restarted, [{ ...deletion, status: "ok", version: 10 }]);
  merge(restarted, {
    cursor: 10,
    changes: [{ ...change, version: 10, data: null }],
  });
  assert.equal(restarted.tasks.length, 0);
});
