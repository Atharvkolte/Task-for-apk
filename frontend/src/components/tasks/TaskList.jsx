import { useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import { ChevronIcon } from "../common/Icons.jsx";
import TaskItem from "./TaskItem.jsx";
import QuickAddTask from "./QuickAddTask.jsx";
import "./TaskList.css";

export default function TaskList({ tasks, completedOnly, defaultDate, listId = "my-tasks" }) {
  const { deleteCompletedTasks } = useTasks();
  const [showCompleted, setShowCompleted] = useState(false);

  const open = tasks.filter((t) => !t.completed);
  const done = tasks.filter((t) => t.completed);

  if (completedOnly) return done.length
    ? done.map(t => <TaskItem key={t.id} task={t} />)
    : <p>No completed tasks yet.</p>;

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
        open.map((t) => <TaskItem key={t.id} task={t} />)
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
              {done.map((t) => (
                <TaskItem key={t.id} task={t} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}