import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { TasklyWidget } from "../api/widgetPlugin.js";
import { useAccount } from "./AuthContext.jsx";
import { resolveWidgetListId } from "../api/widgetList.js";
import { taskFromApi, taskToApi } from "../api/normalize.js";
import { todayISO } from "../utils/date.js";
import { movePositions, taskOrder } from "../utils/taskOrder.js";

const TaskContext = createContext(null);
export const useTasks = () => useContext(TaskContext);

const listFromApi = (list) => ({ id: list.id, name: list.name, position: list.position });

export function TaskProvider({ children }) {
  const { services, user } = useAccount();
  const { todoAPI } = services;
  const [records, setTasks] = useState([]);
  const tasks = useMemo(() => [...records].sort(taskOrder), [records]);
  const [completionCount, setCompletionCount] = useState(0);
  const [lists, setLists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // --- widget bridge state -------------------------------------------------
  const tasksRef = useRef(tasks);
  const listsRef = useRef(lists);
  tasksRef.current = tasks;
  listsRef.current = lists;
  // Widget actions we already applied but the widget doesn't know yet (acked on next snapshot)
  const widgetAckRef = useRef({ toggles: [], adds: [] });
  const [widgetTick, setWidgetTick] = useState(0);

  const refresh = useCallback(async () => {
    const [serverLists, serverTasks] = await Promise.all([todoAPI.getLists(), todoAPI.getTasks()]);
    setLists(serverLists.map(listFromApi));
    setTasks(serverTasks.map(taskFromApi));
  }, []);

  useEffect(() => services.listen?.(refresh), [services, refresh]);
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

  // App -> widget: push lists + open tasks whenever anything changes
  useEffect(() => {
    if (user || !Capacitor.isNativePlatform() || loading || error) return;
    const sent = {
      toggles: [...widgetAckRef.current.toggles],
      adds: [...widgetAckRef.current.adds],
    };
    TasklyWidget.setTasks({
      lists: lists.map(({ id, name }) => ({ id: String(id), name })),
      tasks: tasks
        .filter((task) => !task.completed)
        .map(({ id, listId, title }) => ({ id: String(id), listId: String(listId), title })),
      ackToggles: sent.toggles,
      ackAdds: sent.adds,
    })
      .then(() => {
        const ack = widgetAckRef.current;
        ack.toggles = ack.toggles.filter((id) => !sent.toggles.includes(id));
        ack.adds = ack.adds.filter((id) => !sent.adds.includes(id));
      })
      .catch((syncError) => console.warn("Could not refresh the Taskly widget", syncError));
  }, [tasks, lists, loading, widgetTick]);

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
      dueDate: data.dueDate || (data.repeat && data.repeat !== "none" ? todayISO() : null),
      startTime: startTime || null,
      endTime: endTime || null,
      reminder: data.reminder || null,
      duration,
      reminded: Boolean(data.reminded),
      repeat: data.repeat && data.repeat !== "none" ? data.repeat : null,
    });
    return report(() => todoAPI.createTask(payload), (row) => setTasks((all) => [...all, taskFromApi(row)]));
  };

  const orderQueue = useRef(Promise.resolve());
  const moveTask = (id, target) => {
    const positions = movePositions(tasks, id, target);
    if (!positions.size) return;
    setTasks(all => all.map(row => positions.has(row.id)
      ? { ...row, position: positions.get(row.id) } : row));
    orderQueue.current = orderQueue.current.then(() =>
      report(async () => {
        try {
          await todoAPI.reorderTasks(positions);
        } catch (error) {
          await refresh();
          throw error;
        }
      }));
  };

  const updateTask = (id, changes) => {
    const existing = tasks.find((task) => task.id === id);
    const nextChanges = { ...changes };
    if ("reminder" in changes && changes.reminder !== existing?.reminder) nextChanges.reminded = false;

    if (
      nextChanges.repeat && nextChanges.repeat !== "none" &&
      !nextChanges.dueDate && existing && !existing.dueDate
    ) {
      nextChanges.dueDate = todayISO();
    }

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

  const deleteTask = (id, trash) =>
    report(() => todoAPI.deleteTask(id, trash), () => setTasks((all) => all.filter((task) => task.id !== id)));

  const deleteCompletedTasks = async (taskIds = []) => {
    const requested = new Set(taskIds);
    const ids = tasksRef.current
      .filter(task => task.completed && requested.has(task.id))
      .map(task => task.id);
    if (!ids.length) return;
    const results = await Promise.allSettled(ids.map(id => todoAPI.deleteTask(id)));
    const deleted = new Set(ids.filter((id, index) => results[index].status === "fulfilled"));
    setTasks(all => all.filter(task => !deleted.has(task.id)));
    setError(deleted.size === ids.length ? "" : "Some completed tasks could not be deleted. Please try again.");
  };

  const toggleTask = (id) =>
    report(() => todoAPI.toggleTask(id), (row) => {
      const updated = taskFromApi(row);
      if (updated.completed) setCompletionCount(count => count + 1);
      setTasks((all) => all.map((task) => (task.id === id ? updated : task)));
    });

  // Widget -> app: save whatever the user ticked / added on the home screen
  useEffect(() => {
    if (user || !Capacitor.isNativePlatform() || loading || error) return;
    let busy = false;

    const applyWidgetActions = async () => {
      if (busy) return;
      busy = true;
      let needsAck = false;
      try {
        const { toggles = [], adds = [] } = await TasklyWidget.getPending();
        const ack = widgetAckRef.current;
        const newAdds = adds.filter((item) => !ack.adds.includes(item.tempId));
        const newToggles = toggles.filter((key) => !ack.toggles.includes(key));
        if (!newAdds.length && !newToggles.length) return;

        let currentLists = listsRef.current;
        for (const item of newAdds) {
          let listId = resolveWidgetListId(item.listId, currentLists);
          if (listId == null) {
            const created = await todoAPI.createList({ name: "My Tasks" });
            currentLists = [...currentLists, listFromApi(created)];
            setLists(currentLists);
            listId = created.id;
          }
          const saved = await addTask({ title: item.title, listId });
          if (saved) {
            ack.adds.push(item.tempId);
            needsAck = true;
          }
        }
        for (const key of newToggles) {
          const task = tasksRef.current.find((entry) => String(entry.id) === key);
          if (task && !task.completed) await toggleTask(task.id);
          ack.toggles.push(key);
          needsAck = true;
        }
      } catch (syncError) {
        console.warn("Could not apply the widget task update", syncError);
      } finally {
        if (needsAck) setWidgetTick((n) => n + 1); // publish the snapshot and acknowledgements
        busy = false;
      }
    };

    applyWidgetActions();
    const onVisible = () => {
      if (document.visibilityState === "visible") applyWidgetActions();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(applyWidgetActions, 2000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [loading]);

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
      if ([...replacements.values()].some(task => task.completed)) {
        setCompletionCount(count => count + 1);
      }
      setTasks((all) => [
        ...all.filter((task) => task.listId !== listId),
        ...[...replacements.values()],
      ]);
    });

  return (
    <TaskContext.Provider value={{
      tasks, lists, loading, error, refresh, completionCount,
      addTask, moveTask, updateTask, deleteTask, deleteCompletedTasks, toggleTask,
      addSubtask, toggleSubtask, addList, updateList, deleteList, toggleListCompletion,
    }}>
      {children}
    </TaskContext.Provider>
  );
}
