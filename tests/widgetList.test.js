import test from "node:test";
import assert from "node:assert/strict";
import { resolveWidgetListId } from "../src/api/widgetList.js";
import { taskToApi, taskFromApi } from "../src/api/normalize.js";

const lists = [
  { id: "work", name: "Work" },
  { id: "personal", name: "My Tasks" },
];

test("uses the selected list even when My Tasks is not first", () => {
  assert.equal(resolveWidgetListId("work", lists), "work");
  assert.equal(resolveWidgetListId("personal", lists), "personal");
});

test("missing or deleted selections fall back to My Tasks", () => {
  for (const selection of [undefined, null, "", "deleted"]) {
    assert.equal(resolveWidgetListId(selection, lists), "personal");
  }
  assert.equal(resolveWidgetListId(null, [{ id: "p", name: " my tasks " }]), "p");
});

test("signals when My Tasks needs to be created without changing existing lists", () => {
  const existing = [{ id: "work", name: "Work" }];
  assert.equal(resolveWidgetListId(null, existing), null);
  assert.deepEqual(existing, [{ id: "work", name: "Work" }]);
});

test("selected list survives task serialization and loading", () => {
  const listId = resolveWidgetListId("work", lists);
  const payload = taskToApi({ title: "Review", listId });
  assert.equal(payload.list_id, "work");
  assert.equal(taskFromApi({ id: "task", ...payload }).listId, "work");
});
