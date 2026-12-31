import test from "node:test";
import assert from "node:assert/strict";
import { movePositions, taskOrder } from "../src/utils/taskOrder.js";
import { taskFromApi } from "../src/api/normalize.js";

const tasks = () => ["a", "b", "c", "d"].map((id, index) =>
  taskFromApi({ id, title: id, completed: false, created_at: new Date(index).toISOString() }));
function move(rows, from, to) {
  const positions = movePositions(rows, from, to);
  return rows.map(t => positions.has(t.id) ? { ...t, position: positions.get(t.id) } : t).sort(taskOrder);
}
test("order survives repeated moves, reload and adding another task", () => {
  let rows = move(tasks(), "a", "d");
  assert.deepEqual(rows.map(t => t.id), ["b", "c", "d", "a"]);
  rows = move(rows, "d", "b");
  rows.push({ id: "new", createdAt: 99 });
  assert.deepEqual(JSON.parse(JSON.stringify(rows)).reverse().sort(taskOrder).map(t => t.id),
    ["d", "b", "c", "a", "new"]);
});
test("reordering does not cross completion groups or change hidden tasks' relative order", () => {
  const rows = tasks();
  assert.deepEqual(move(rows, "d", "a").map(t => t.id), ["d", "a", "b", "c"]);
  rows[0].completed = true;
  assert.equal(movePositions(rows, "b", "a").size, 0);
  assert.equal(movePositions(rows, "c", "d").has("a"), false);
  assert.equal(movePositions(rows, "c", "missing").size, 0);
});
