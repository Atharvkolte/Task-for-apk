// Expanded task details: description, subtasks, and action bar.
import SourceNote from "../notes/SourceNote.jsx";
import { useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import "./TaskDetails.css";

export default function TaskDetails({ task, onClose, onDelete }) {
  const { updateTask, addSubtask, toggleSubtask } = useTasks();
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

      {task.subtasks.map((s) => (
        <div key={s.id} className={`subtask ${s.done ? "completed" : ""}`}>
          <button
            type="button"
            className={`check small ${s.done ? "checked-state" : ""}`}
            onClick={() => toggleSubtask(task.id, s.id)}
            aria-label="Complete subtask"
          />
          <span>{s.title}</span>
          <SourceNote source={"step/" + task.id + "/" + s.id} title={s.title} icon="🎯" label={"Milestone notes for " + s.title} compact />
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
        <button type="button" className="text-btn danger" onClick={onDelete}>
          Delete
        </button>
        <button type="button" className="primary-btn" onClick={handleDone}>
          Done
        </button>
      </div>
    </div>
  );
}
