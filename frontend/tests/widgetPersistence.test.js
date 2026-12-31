import test from "node:test";
import assert from "node:assert/strict";
import { guestServices } from "../src/api/api.js";
import { resolveWidgetListId } from "../src/api/widgetList.js";
import { taskToApi } from "../src/api/normalize.js";

const { todoAPI } = guestServices;

test("widget list routing preserves existing tasks and lists", async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  try {
    const [personal] = await todoAPI.getLists();
    const work = await todoAPI.createList({ name: "Work" });
    const existing = await todoAPI.createTask(taskToApi({ title: "Existing", listId: personal.id }));
    const lists = await todoAPI.getLists();
    for (const [title, selection] of [["Selected", work.id], ["Fallback", null]]) {
      const listId = resolveWidgetListId(selection, lists);
      await todoAPI.createTask(taskToApi({ title, listId }));
    }
    const tasks = await todoAPI.getTasks();
    assert.equal(tasks.find((task) => task.id === existing.id).title, "Existing");
    assert.equal(tasks.find((task) => task.title === "Selected").list_id, work.id);
    assert.equal(tasks.find((task) => task.title === "Fallback").list_id, personal.id);
    assert.deepEqual(await todoAPI.getLists(), lists);
  } finally {
    delete globalThis.localStorage;
  }
});
