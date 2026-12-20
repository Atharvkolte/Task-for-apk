import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { todoAPI } from "../api/api.js";
import { taskFromApi, taskToApi } from "../api/normalize.js";

const TaskContext = createContext(null);
export const useTasks = () => useContext(TaskContext);

const listFromApi = (list) => ({ id: list.id, name: list.name, position: list.position });

export function TaskProvider({ children }) {
  const [tasks, setTasks] = useState([]);
  const [lists, setLists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    
    const [serverLists, serverTasks] = await Promise.all([todoAPI.getLists(), todoAPI.getTasks()]);
    setLists(serverLists.map(listFromApi));
    setTasks(serverTasks.map(taskFromApi));
  }, []);

  useEffect(() => {
    let active = true;
    setTasks([]);
    setLists([]);
    setLoading(true);
    setError("");
    (async () => {
      try {
        const [serverLists, serverTasks] = await Promise.all([todoAPI.getLists(), todoAPI.getTasks()]);
        if (active) {
          setLists(serverLists.map(listFromApi));
          setTasks(serverTasks.map(taskFromApi));
        }
      } catch (loadError) {
        if (active) setError(loadError.message || "Could not load your tasks");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const report = async (operation, onSuccess) => {
    try {
      setError("");
      const result = await operation();
      onSuccess?.(result);
      return result;
    } catch (operationError) {
      setError(operationError.message || "The change could not be saved");
      console.error("Task API request failed", operationError);
      return null;
    }
  };

  const addTask = (data = {}) => {
    const listId = data.listId || lists[0]?.id;
    if (!listId) {
      setError("Your task lists are still loading");
      return;
    }
    const duration = Number(data.duration) || 60;
    const startTime = data.startTime || "";
    const endTime = data.endTime || "";
    const payload = taskToApi({
      title: data.title || "",
      description: data.description || "",
      listId,
      completed: Boolean(data.completed),
      starred: Boolean(data.starred),
      dueDate: data.dueDate || null,
      startTime: startTime || null,
      endTime: endTime || null,
      reminder: data.reminder || null,
      duration,
      reminded: Boolean(data.reminded),
      repeat: data.repeat && data.repeat !== "none" ? data.repeat : null,
    });
    return report(() => todoAPI.createTask(payload), (row) => setTasks((all) => [...all, taskFromApi(row)]));
  };

  const updateTask = (id, changes) => {
    const existing = tasks.find((task) => task.id === id);
    const nextChanges = { ...changes };

    if (
      ("startTime" in nextChanges || "endTime" in nextChanges) &&
      !("duration" in nextChanges) &&
      existing
    ) {
      const start = nextChanges.startTime ?? existing.startTime;
      const end = nextChanges.endTime ?? existing.endTime;
      if (start && end) {
        const [sh, sm] = start.split(":").map(Number);
        const [eh, em] = end.split(":").map(Number);
        let diff = (eh * 60 + em) - (sh * 60 + sm);
        if (diff <= 0) diff += 24 * 60;
        nextChanges.duration = diff;
      }
    }

    return report(() => todoAPI.updateTask(id, taskToApi(nextChanges)), (row) => {
      const updated = taskFromApi(row);
      setTasks((all) => all.map((task) => (task.id === id ? updated : task)));
    });
  };

  const deleteTask = (id) =>
    report(() => todoAPI.deleteTask(id), () => setTasks((all) => all.filter((task) => task.id !== id)));

  const deleteCompletedTasks = (taskIds = []) =>
    report(
      () => Promise.all(taskIds.map((id) => todoAPI.deleteTask(id))),
      () => {
        const ids = new Set(taskIds);
        setTasks((all) => all.filter((task) => !ids.has(task.id)));
      }
    );

  const toggleTask = (id) =>
    report(() => todoAPI.toggleTask(id), (row) => {
      const updated = taskFromApi(row);
      setTasks((all) => all.map((task) => (task.id === id ? updated : task)));
    });

  const addSubtask = (id, title) =>
    report(() => todoAPI.addSubtask(id, { title }), (subtask) => {
      setTasks((all) => all.map((task) => task.id === id
        ? { ...task, subtasks: [...task.subtasks, { id: subtask.id, title: subtask.title, done: subtask.done, position: subtask.position }] }
        : task));
    });

  const toggleSubtask = (id, subId) => {
    const task = tasks.find((item) => item.id === id);
    const subtask = task?.subtasks.find((item) => item.id === subId);
    if (!subtask) return;
    report(() => todoAPI.updateSubtask(id, subId, { done: !subtask.done }), (updated) => {
      setTasks((all) => all.map((item) => item.id === id
        ? { ...item, subtasks: item.subtasks.map((child) => child.id === subId ? { ...child, done: updated.done } : child) }
        : item));
    });
  };

  const addList = async (name) => {
    const row = await report(() => todoAPI.createList({ name }), (created) =>
      setLists((all) => [...all, listFromApi(created)])
    );
    return row?.id;
  };

  const updateList = (id, changes) =>
    report(() => todoAPI.updateList(id, changes), (row) => {
      const updated = listFromApi(row);
      setLists((all) => all.map((list) => list.id === id ? updated : list));
    });

  const deleteList = (id) =>
    report(() => todoAPI.deleteList(id), () => {
      setLists((all) => all.filter((list) => list.id !== id));
      setTasks((all) => all.filter((task) => task.listId !== id));
    });

  const toggleListCompletion = (listId) =>
    report(() => todoAPI.toggleAll(listId), (rows) => {
      const replacements = new Map(rows.map((row) => [row.id, taskFromApi(row)]));
      setTasks((all) => [
        ...all.filter((task) => task.listId !== listId),
        ...[...replacements.values()],
      ]);
    });

  return (
    <TaskContext.Provider value={{
      tasks, lists, loading, error, refresh,
      addTask, updateTask, deleteTask, deleteCompletedTasks, toggleTask,
      addSubtask, toggleSubtask, addList, updateList, deleteList, toggleListCompletion,
    }}>
      {children}
    </TaskContext.Provider>
  );
}
