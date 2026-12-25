// Checks every 20s and shows a browser notification when a reminder is due.
import { useEffect, useRef } from "react";
import { useTasks } from "../context/TaskContext.jsx";

export default function useReminders() {
  const { tasks, updateTask } = useTasks();
  const ref = useRef(tasks);
  ref.current = tasks;

  useEffect(() => {
    const id = setInterval(() => {
      ref.current.forEach((t) => {
        if (!t.completed && t.reminder && !t.reminded && new Date(t.reminder) <= new Date()) {
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification("Task reminder", { body: t.title });
          }
          updateTask(t.id, { reminded: true });
        }
      });
    }, 20000);
    return () => clearInterval(id);
  }, [updateTask]);
}
