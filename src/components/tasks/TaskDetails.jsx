// Expanded task details: description, subtasks, and action bar.
import { useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import "./TaskDetails.css";

export default function TaskDetails({ task, onClose }) {
  const { lists, updateTask, addSubtask, toggleSubtask, deleteTask } = useTasks();
  const [descDraft, setDescDraft] = useState(task.description || "");
  const [sub, setSub] = useState("");

  const commitDescription = () => {
    if (descDraft !== (task.description || "")) {
      updateTask(task.id, { description: descDraft });
    }
  };

  const submitSub = (e) => {
    e.preventDefault();
    if (!sub.trim()) return;
    addSubtask(task.id, sub.trim());
    setSub("");
  };

  const handleDone = () => {
    commitDescription();
    onClose();
  };

  return (
    <div className="details" onClick={(e) => e.stopPropagation()}>
      <textarea
        className="details-desc-input"
        rows={2}
        value={descDraft}
        onChange={(e) => setDescDraft(e.target.value)}
        onBlur={commitDescription}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleDone();
          }
        }}
        placeholder="Add description"
        aria-label="Edit task description"
      />

      <label className="details-list-field">
        <span>Move to list</span>
        <select
          value={task.listId}
          onChange={(e) => updateTask(task.id, { listId: e.target.value })}
          aria-label="Move task to list"
        >
          {lists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </select>
      </label>

      {task.subtasks.map((s) => (
        <div key={s.id} className={`subtask ${s.done ? "completed" : ""}`}>
          <button
            type="button"
            className="check small"
            onClick={() => toggleSubtask(task.id, s.id)}
            aria-label="Complete subtask"
          />
          <span>{s.title}</span>
        </div>
      ))}

      <form onSubmit={submitSub} className="subtask-add">
        <input
          value={sub}
          onChange={(e) => setSub(e.target.value)}
          placeholder="Add subtask"
        />
      </form>

      <div className="details-bar">
        <span className="grow" />
        <button type="button" className="text-btn danger" onClick={() => deleteTask(task.id)}>
          Delete
        </button>
        <button type="button" className="primary-btn" onClick={handleDone}>
          Done
        </button>
      </div>
    </div>
  );
}
