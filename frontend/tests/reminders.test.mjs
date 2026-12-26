import test from "node:test";
import assert from "node:assert/strict";
import { taskFromApi, taskToApi } from "../src/api/normalize.js";
import { deliverDue, reminderPlan } from "../src/hooks/reminderPlan.js";

const row = {id: "task", title:"Call", reminder_at:"2027-11-07T06:30:00Z"};

test("absolute reminders survive a timezone change and a repeated local clock hour", () => {
  const initial = process.env.TZ;
  try {
    process.env.TZ = "America/New_York";
    const task = taskFromApi(row);
    const before = reminderPlan([task], "me");
    assert.equal(before[0].at, Date.parse(row.reminder_at));
    process.env.TZ = "Asia/Kolkata";
    assert.deepEqual(reminderPlan([taskFromApi(row)], "me"), before);
    assert.deepEqual(reminderPlan([task], "me"), before);
    assert.equal("reminderInstant" in taskToApi(task), false);
    assert.deepEqual(reminderPlan([{...task,completed:true}], "me"), []);
    assert.deepEqual(reminderPlan([], "me"), []);
  } finally {
    if (initial) process.env.TZ = initial;
    else delete process.env.TZ;
  }
});

test("denied delivery is retryable, repeated sync is silent and reschedules are independent", async () => {
  const task = taskFromApi(row);
  const plan = reminderPlan([task,task], "a");
  assert.equal(plan.length,1);
  const markers = new Map();
  const storage = {getItem:key=>markers.get(key),setItem:(k,v)=>markers.set(k,v)};
  const seen = [];
  const show = item => seen.push(item.key);
  const now = plan[0].at;
  await deliverDue(plan, now-1, storage, show);
  await assert.rejects(deliverDue(plan, now, storage, () => {throw Error("denied")}));
  assert.equal(markers.size,0);
  await deliverDue(plan, now, storage, show);
  await deliverDue(plan, now+1, storage, show);
  assert.equal(seen.length,1);
  await deliverDue(reminderPlan([task], "b"), now, storage, show);
  await deliverDue(reminderPlan([{...task,reminderInstant:new Date(now+5000).toISOString()}], "a"), now+5000, storage, show);
  assert.equal(new Set(seen).size,3);
});
