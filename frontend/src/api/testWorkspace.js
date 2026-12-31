import { testClient } from "./client.js";

// Explicit test builds only. Never merge remote rows into on-device storage.
export function testWorkspace(owner, expire) {
  const api = testClient(owner, expire);
  const task = id => "/tasks/" + id;
  const habit = id => "/habits/" + id;
  const child = id => task(id) + "/subtasks";
  const entry = (id, day) => habit(id) + "/entries/" + day;
  const todoAPI = {
    async getLists() {
      const lists = await api("/lists");
      if (lists.length) return lists;
      return [await api("/lists", "POST", { name: "My Tasks" }, "initial-list")];
    },
    createList: data => api("/lists", "POST", data),
    updateList: (id, data) => api("/lists/" + id, "PATCH", data),
    deleteList: id => api("/lists/" + id, "DELETE"),
    getTasks: () => api("/tasks"),
    reorderTasks: positions => Promise.all(Array.from(positions, ([id, position]) =>
      api(task(id), "PATCH", { position }))),
    createTask: data => api("/tasks", "POST", data),
    updateTask: (id, data) => api(task(id), "PATCH", data),
    deleteTask: id => api(task(id), "DELETE"),
    async toggleTask(id) {
      const row = await api(task(id));
      return todoAPI.updateTask(id, { completed: !row.completed });
    },
    async toggleAll(id) {
      const rows = (await todoAPI.getTasks()).filter(t => t.list_id === id);
      const completed = rows.some(t => !t.completed);
      return Promise.all(rows.map(t => todoAPI.updateTask(t.id, { completed })));
    },
    addSubtask: (id, data) => api(child(id), "POST", data),
    updateSubtask: (id, subId, data) => api(child(id) + "/" + subId, "PATCH", data),
  };
  const habitAPI = {
    getHabits: () => api("/habits"),
    createHabit: data => api("/habits", "POST", data),
    updateHabit: (id, data) => api(habit(id), "PATCH", data),
    deleteHabit: id => api(habit(id), "DELETE"),
    setEntry: (id, day, value) => api(entry(id, day), "PUT", { value }),
    setNote: (id, day, note) => api(entry(id, day), "PUT", { note }),
  };
  return { todoAPI, habitAPI };
}
