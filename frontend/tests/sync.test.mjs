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

test("nested notes survive guest import, editing and parent deletion", async () => {
  const { empty, migrate, put } = await import("../src/sync/records.js");
  const state = empty();
  const page = { id: "p", title: "Ideas", body: "draft", icon: "📚", parent_id: null };
  const child = { ...page, id: "c", parent_id: "p" };
  await migrate(state, { ...empty(), pages: [child, page] }, "owner", true);
  const [nested, root] = state.pages;
  assert.equal(nested.parent_id, root.id);
  assert.notEqual(root.id, page.id);
  put(state, "pages", nested.id, { ...nested, body: "edited" });
  put(state, "pages", root.id, null);
  assert.equal(state.pages.length, 1);
  assert.equal(state.queue.length, 1);
  assert.equal(state.queue[0].data.body, "edited");
});

test("tasks share independent pages, including after account import", async t => {
  const vite = await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}});
  t.after(() => vite.close());
  const {localServices} = await vite.ssrLoadModule("/src/api/api.js");
  const {empty, put, migrate} = await vite.ssrLoadModule("/src/sync/records.js");
  const {batch} = await vite.ssrLoadModule("/src/sync/engine.js");
  const state = empty();
  const {todoAPI, notesAPI} = localServices({
    readAll: async table => structuredClone(state[table]),
    writeRecord: async (table,row) => put(state,table,row.id,row),
    removeRecord: async (table,id) => put(state,table,id,null),
  });
  const a = await todoAPI.createTask({title:"Study",description:"Short version"});
  const b = await todoAPI.createTask({title:"Review"});
  const linked = await notesAPI.linkTask(a.id);
  await notesAPI.linkTask(a.id);
  assert.equal(state.pages.length,1);
  const page = state.pages[0];
  assert.equal(page.title,"Study");
  assert.equal(linked.description,"Short version");
  await notesAPI.linkTask(b.id,page.id);
  await notesAPI.savePage({...page,title:"Reference",body:"Long version"});
  await todoAPI.toggleTask(a.id);
  assert.equal(state.tasks[0].note_page_id,page.id);
  assert.equal(state.tasks[0].title,"Study");
  const account = empty();
  await migrate(account,state,"owner",true);
  assert.ok(account.tasks.every(task => task.note_page_id === account.pages[0].id));
  assert.equal(batch(account)[0].entity,"pages");
  await todoAPI.deleteTask(a.id);
  assert.equal(state.pages[0].body,"Long version");
  await notesAPI.deletePage(page.id);
  assert.equal(state.tasks[0].note_page_id,null);
  assert.equal(state.tasks[0].id,b.id);
});

test("deletion protects shared descendants, rechecks changes and restores a whole branch", async t => {
  const vite = await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}});
  t.after(() => vite.close());
  const {localServices} = await vite.ssrLoadModule("/src/api/api.js");
  const {empty, put} = await vite.ssrLoadModule("/src/sync/records.js");
  const {batch} = await vite.ssrLoadModule("/src/sync/engine.js");
  const state = empty();
  const {todoAPI, notesAPI} = localServices({
    readAll: async table => structuredClone(state[table]),
    writeRecord: async (table,row) => put(state,table,row.id,row),
    removeRecord: async (table,id) => put(state,table,id,null),
  });
  const a = await todoAPI.createTask({title:"Study"});
  const b = await todoAPI.createTask({title:"Review"});
  const root = (await notesAPI.linkTask(a.id)).note_page_id;
  await notesAPI.savePage({id:"child",parent_id:root,title:"Section",body:"text"});
  const first = await notesAPI.deletionPlan(a.id);
  await notesAPI.linkTask(b.id, "child");
  assert.ok((await notesAPI.deletionPlan(a.id)).shared);
  await assert.rejects(todoAPI.deleteTask(a.id,first));
  assert.equal(state.tasks.length,2);
  await todoAPI.deleteTask(b.id);
  assert.equal((await notesAPI.getPages()).length,2);
  state.queue = [];
  state.versions["tasks/"+a.id] = 11;
  await todoAPI.deleteTask(a.id,first);
  assert.equal(batch(state)[0].entity,"tasks");
  assert.equal((await notesAPI.getPages()).length,0);
  const trash = await notesAPI.getTrash();
  assert.equal(trash.length,2);
  assert.equal(trash[0].trash_id,trash[1].trash_id);
  await notesAPI.restore(trash[0].trash_id);
  assert.equal((await notesAPI.getPages()).length,2);
  assert.equal(state.pages[1].parent_id,root);
  assert.equal(state.pages[1].body,"text");
  await assert.rejects(notesAPI.emptyTrash(trash),/Trash changed/);
  assert.equal(state.pages.length,2);
  await notesAPI.deletePage(root);
  await notesAPI.deletePage("child");
  await notesAPI.savePage({id:"keep",title:"Keep",body:"unrelated"});
  await notesAPI.emptyTrash(await notesAPI.getTrash());
  assert.deepEqual(state.pages.map(page => page.id),["keep"]);
});

test("daily notes and project and milestone links survive account import", async () => {
  const {empty,migrate} = await import("../src/sync/records.js");
  const state = empty();
  const source = {...empty(),lists:[{id:"l",name:"Course"}],habits:[{id:"h"}],
    tasks:[{id:"t",subtasks:[{id:"s"}]}],
    pages:["day/2030-03-04","list/l","step/t/s","habit/h/2030-03-04"].map((source_key,i) =>
      ({id:String(i),title:"Test",icon:"📄",body:"",source_key}))};
  await migrate(state,source,"owner",true);
  assert.deepEqual(state.pages.map(p => p.source_key),[
    "day/2030-03-04","list/"+state.lists[0].id,
    "step/"+state.tasks[0].id+"/"+state.tasks[0].subtasks[0].id,
    "habit/"+state.habits[0].id+"/2030-03-04",
  ]);
});
