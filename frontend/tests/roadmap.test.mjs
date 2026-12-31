import test from "node:test";
import assert from "node:assert/strict";
import { taskFromApi, taskToApi } from "../src/api/normalize.js";

test("roadmap dates, priorities and subtasks survive client conversion", () => {
  for (let day = 1; day <= 7; day++) {
    const due_date = `2030-01-0${day}`;
    const priority = 1 + (day - 1) % 3;
    const subtasks = ["Plan", "Review"].map((title, position) => ({
      id: `${day}-${position}`, title, position, done: false,
    }));
    const task = taskFromApi({ due_date, priority, subtasks });
    assert.equal(task.dueDate, due_date);
    assert.equal(task.priority, priority);
    assert.deepEqual(task.subtasks, subtasks);
    assert.equal(taskToApi(task).priority, priority);
  }
  assert.equal(taskFromApi({}).priority, 0);
});
