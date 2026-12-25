import * as guestDatabase from "./database.js";

export function localServices({ readAll, removeRecord, writeRecord, defaultId, sync }) {
  const id = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const now = () => new Date().toISOString();

  const todoAPI = {
    async getLists() {
      let lists = await readAll("lists");
      if (!lists.length) {
        const list = { id: defaultId || id(), name: "My Tasks", position: 0 };
        await writeRecord("lists", list);
        lists = [list];
      }
      return lists.sort((a, b) => a.position - b.position);
    },
    async createList(body) {
      const lists = await readAll("lists");
      const list = { id: id(), name: body.name, position: lists.length };
      await writeRecord("lists", list);
      return list;
    },
    async updateList(listId, body) {
      const list = (await readAll("lists")).find((item) => item.id === listId);
      if (!list) throw new Error("List not found");
      const updated = { ...list, ...body };
      await writeRecord("lists", updated);
      return updated;
    },
    async deleteList(listId) {
      await removeRecord("lists", listId);
      for (const task of await readAll("tasks")) if (task.list_id === listId) await removeRecord("tasks", task.id);
    },
    async toggleAll(listId) {
      const tasks = (await readAll("tasks")).filter((task) => task.list_id === listId);
      const completed = tasks.some((task) => !task.completed);
      const updated = [];
      for (const task of tasks) {
        const row = { ...task, completed, updated_at: now() };
        await writeRecord("tasks", row);
        updated.push(row);
      }
      return updated;
    },
    async getTasks() { return (await readAll("tasks")).sort((a, b) => a.created_at.localeCompare(b.created_at)); },
    async createTask(body) {
      const task = { id: id(), description: "", completed: false, starred: false, reminded: false, repeat: null, subtasks: [], ...body, created_at: now(), updated_at: now() };
      await writeRecord("tasks", task);
      return task;
    },
    async updateTask(taskId, body) {
      const task = (await readAll("tasks")).find((item) => item.id === taskId);
      if (!task) throw new Error("Task not found");
      const updated = { ...task, ...body, updated_at: now() };
      await writeRecord("tasks", updated);
      return updated;
    },
    async deleteTask(taskId) { await removeRecord("tasks", taskId); },
    async toggleTask(taskId) {
      const task = (await readAll("tasks")).find((item) => item.id === taskId);
      if (!task) throw new Error("Task not found");
      const updated = { ...task, completed: !task.completed, updated_at: now() };
      await writeRecord("tasks", updated);
      return updated;
    },
    async deleteCompleted() {
      for (const task of await readAll("tasks")) if (task.completed) await removeRecord("tasks", task.id);
    },
    async addSubtask(taskId, body) {
      const task = (await readAll("tasks")).find((item) => item.id === taskId);
      if (!task) throw new Error("Task not found");
      const subtask = { id: id(), title: body.title, done: false, position: task.subtasks.length };
      await writeRecord("tasks", { ...task, subtasks: [...task.subtasks, subtask], updated_at: now() });
      return subtask;
    },
    async updateSubtask(taskId, subtaskId, body) {
      const task = (await readAll("tasks")).find((item) => item.id === taskId);
      if (!task) throw new Error("Task not found");
      const subtasks = task.subtasks.map((child) => child.id === subtaskId ? { ...child, ...body } : child);
      const updated = subtasks.find((child) => child.id === subtaskId);
      await writeRecord("tasks", { ...task, subtasks, updated_at: now() });
      return updated;
    },
  };

  const habitAPI = {
    async getHabits() {
      const [habits, entries] = await Promise.all([readAll("habits"), readAll("entries")]);
      return habits.map((habit) => ({ ...habit, entries: entries.filter((entry) => entry.habit_id === habit.id) }));
    },
    async createHabit(body) {
      const habit = { id: id(), ...body, created_at: now() };
      await writeRecord("habits", habit);
      return { ...habit, entries: [] };
    },
    async updateHabit(habitId, body) {
      const habit = (await readAll("habits")).find((item) => item.id === habitId);
      if (!habit) throw new Error("Habit not found");
      const updated = { ...habit, ...body };
      await writeRecord("habits", updated);
      return updated;
    },
    async deleteHabit(habitId) {
      await removeRecord("habits", habitId);
      for (const entry of await readAll("entries")) if (entry.habit_id === habitId) await removeRecord("entries", entry.id);
    },
    async setEntry(habitId, date, value) {
      const previous = (await readAll("entries")).find(e => e.habit_id === habitId && e.entry_date === date);
      const entryId = previous?.id || (sync ? id() : `${habitId}:${date}`);
      const entry = { id: entryId, habit_id: habitId, entry_date: date, value, note: previous?.note || null };
      await writeRecord("entries", entry);
      return entry;
    },
    async setNote(habitId, date, note) {
      const previous = (await readAll("entries")).find(e => e.habit_id === habitId && e.entry_date === date);
      const entryId = previous?.id || (sync ? id() : `${habitId}:${date}`);
      const entry = { id: entryId, habit_id: habitId, entry_date: date, value: previous?.value || 0, note };
      await writeRecord("entries", entry);
      return entry;
    },
  };

  return { todoAPI, habitAPI };
}

export const guestServices = localServices(guestDatabase);
