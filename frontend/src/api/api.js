import * as guestDatabase from "./database.js";

export function localServices({ readAll, removeRecord, writeRecord, saveTaskOrder, commitPageGroup, defaultId, sync }) {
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
    async reorderTasks(positions) {
      if (saveTaskOrder) return saveTaskOrder(positions, now());
      const rows = await readAll("tasks");
      for (const row of rows) {
        if (positions.has(row.id)) {
          await writeRecord("tasks", { ...row, position: positions.get(row.id), updated_at: now() });
        }
      }
    },
    async updateTask(taskId, body) {
      const task = (await readAll("tasks")).find((item) => item.id === taskId);
      if (!task) throw new Error("Task not found");
      const updated = { ...task, ...body, updated_at: now() };
      await writeRecord("tasks", updated);
      return updated;
    },
    async deleteTask(taskId, trash = null) {
      if (trash) {
        const plan = await notesAPI.deletionPlan(taskId);
        if (!plan || plan.shared || plan.pageId !== trash.pageId ||
            JSON.stringify(plan.ids) !== JSON.stringify(trash.ids))
          throw new Error("The linked pages changed. Review the deletion again.");
        await moveToTrash(plan.ids, taskId);
      } else await removeRecord("tasks", taskId);
      return true;
    },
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

  async function setTrashGroup(pages, group, taskId) {
    const rows = pages.map(page => ({...page, trash_id: group, updated_at: now()}));
    if (commitPageGroup) return commitPageGroup(rows, taskId);
    // The signed-in sync engine commits the whole call in one snapshot.
    for (const row of rows) await writeRecord("pages", row);
    if (taskId) await removeRecord("tasks", taskId);
  }

  async function moveToTrash(ids, taskId) {
    const selected = new Set(ids);
    const pages = (await notesAPI.getPages()).filter(page => selected.has(page.id));
    if (taskId && pages.length !== selected.size) throw new Error("Linked pages changed.");
    await setTrashGroup(pages, id(), taskId);
  }

  const notesAPI = {
    getPages: async () => (await readAll("pages")).filter(p => !p.trash_id),
    getTrash: async () => (await readAll("pages")).filter(p => p.trash_id),
    async emptyTrash(confirmed) {
      const rows = await notesAPI.getTrash();
      const groups = new Map(confirmed.map(({id,trash_id}) => [id,trash_id]));
      if (rows.length !== groups.size || rows.some(p => groups.get(p.id) !== p.trash_id))
        throw new Error("Trash changed. Review the pages and try again.");
      for (const page of rows) await removeRecord("pages",page.id);
    },
    async restore(group) {
      if (!group) return;
      const pages = (await notesAPI.getTrash()).filter(page => page.trash_id === group);
      await setTrashGroup(pages, null);
    },
    async sourcePage(source_key, pageId, title, icon, body = "") {
      const pages = await readAll("pages");
      const match = pages.find(p => !p.trash_id && p.source_key === source_key);
      if (match) return match.id;
      const page = {
        id: pages.some(p => p.id === pageId) ? id() : pageId,
        source_key, parent_id:null, title:title.slice(0,300), icon,
        body:body.slice(0,1000000), created_at:now(),
      };
      await notesAPI.savePage(page);
      return page.id;
    },
    async deletionPlan(taskId) {
      const tasks = await readAll("tasks");
      const pageId = tasks.find(t => t.id === taskId)?.note_page_id;
      if (!pageId) return null;
      const pages = await notesAPI.getPages();
      const root = pages.find(p => p.id === pageId);
      if (!root) return null;
      const children = new Map();
      for (const page of pages) {
        if (!children.has(page.parent_id)) children.set(page.parent_id, []);
        children.get(page.parent_id).push(page.id);
      }
      const branch = new Set([pageId]);
      for (const parent of branch)
        for (const child of children.get(parent) || []) branch.add(child);
      const shared = tasks.some(t => t.id !== taskId && branch.has(t.note_page_id));
      return {pageId, title: root.title.trim() || "Untitled", ids: [...branch].sort(), shared};
    },
    async savePage(page) {
      await writeRecord("pages", { ...page, updated_at: now() });
    },
    async linkTask(taskId, pageId = null) {
      const task = (await readAll("tasks")).find(row => row.id === taskId);
      if (!task) throw new Error("Task no longer available.");
      const pages = await notesAPI.getPages();
      const linked = pages.find(row => row.id === task.note_page_id);
      if (linked) return task;
      if (pageId && !pages.some(row => row.id === pageId))
        throw new Error("Page no longer available.");
      if (!pageId) {
        pageId = id();
        await notesAPI.savePage({
          id: pageId, parent_id: null, icon: "📝", title: task.title.slice(0, 300),
          body: "", created_at: now(),
        });
      }
      return todoAPI.updateTask(taskId, { note_page_id: pageId });
    },
    async deletePage(pageId) {
      for (const task of await readAll("tasks"))
        if (task.note_page_id === pageId)
          await todoAPI.updateTask(task.id, {note_page_id: null});
      await moveToTrash([pageId]);
    },
  };
  return { todoAPI, habitAPI, notesAPI };
}

export const guestServices = localServices(guestDatabase);
