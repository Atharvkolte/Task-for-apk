import { useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import { ChevronIcon } from "../common/Icons.jsx";
import OrderedTasks from "./OrderedTasks.jsx";
import QuickAddTask from "./QuickAddTask.jsx";
import "./TaskList.css";

export default function TaskList({ tasks, completedOnly, byDate, defaultDate, listId = "my-tasks" }) {
  const { deleteCompletedTasks } = useTasks();
  const [showCompleted, setShowCompleted] = useState(false);

  const open = tasks.filter((t) => !t.completed);
  const done = tasks.filter((t) => t.completed);

  if (completedOnly) return done.length
    ? <OrderedTasks rows={done} />
    : <p>No completed tasks yet.</p>;

  const groups = new Map();
  for (const task of open) {
    const key = byDate ? task.dueDate : "open";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(task);
  }

  const handleDeleteCompleted = (e) => {
    e.stopPropagation();
    deleteCompletedTasks(done.map((t) => t.id));
    setShowCompleted(false);
  };

  return (
    <div className="task-list">
      {!tasks.length ? (
        <p className="empty">Nothing here yet. Add a task below.</p>
      ) : (
        Array.from(groups, ([date, rows]) =>
          <OrderedTasks key={date} rows={rows} />)
      )}

      <QuickAddTask defaultDate={defaultDate} listId={listId} />

      {done.length > 0 && (
        <div className="completed-section">
          <div className="done-bar">
            <button
              type="button"
              className="done-toggle"
              aria-expanded={showCompleted}
              onClick={() => setShowCompleted((prev) => !prev)}
            >
              <span className={`done-chev ${showCompleted ? "open" : ""}`}>
                <ChevronIcon />
              </span>
              <span>Completed ({done.length})</span>
            </button>

            <button
              type="button"
              className="delete-completed-btn"
              onClick={handleDeleteCompleted}
              title="Delete all completed tasks"
            >
              Delete completed
            </button>
          </div>

          <div className={`completed-collapse ${showCompleted ? "open" : ""}`}>
            <div className="completed-inner">
              <OrderedTasks rows={done} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
