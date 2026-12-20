// Expanded task details: description, subtasks, and action bar.
import { useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import { addMinutesToTime, todayISO } from "../../utils/date.js";
import "./TaskDetails.css";

function diffMinutesHHMM(startHHMM, endHHMM) {
  if (!startHHMM || !endHHMM) return null;
  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return null;
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) diff += 24 * 60;
  return diff;
}

export default function TaskDetails({ task, onClose }) {
  const { lists, updateTask, addSubtask, toggleSubtask, deleteTask } = useTasks();
  const [descDraft, setDescDraft] = useState(task.description || "");
  const [sub, setSub] = useState("");

  const reminderStart =
    task.reminder && task.reminder.includes("T")
      ? task.reminder.split("T")[1].slice(0, 5)
      : "";
  const startVal = task.startTime || reminderStart || "";
  const durationVal = Number(task.duration) || 60;
  const endVal =
    task.endTime || (startVal ? addMinutesToTime(startVal, durationVal).endTime : "");

  const commitDescription = () => {
    if (descDraft !== (task.description || "")) {
      updateTask(task.id, { description: descDraft });
    }
  };

  const handleStartChange = (nextStart) => {
    if (!nextStart) {
      updateTask(task.id, {
        startTime: null,
        endTime: null,
        reminder: "",
        reminded: false,
      });
      return;
    }
    const datePart = task.dueDate || todayISO();
    const { endTime } = addMinutesToTime(nextStart, durationVal);
    updateTask(task.id, {
      dueDate: datePart,
      startTime: nextStart,
      endTime,
      reminder: `${datePart}T${nextStart}`,
      reminded: false,
    });
  };

  const handleEndChange = (nextEnd) => {
    const start = startVal || "09:00";
    const datePart = task.dueDate || todayISO();
    const diff = diffMinutesHHMM(start, nextEnd) ?? durationVal;
    updateTask(task.id, {
      dueDate: datePart,
      startTime: start,
      endTime: nextEnd,
      duration: diff,
      reminder: `${datePart}T${start}`,
      reminded: false,
    });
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

      <div className="details-time-row">
        <label className="details-list-field">
          <span>Start time</span>
          <input
            type="time"
            value={startVal}
            onChange={(e) => handleStartChange(e.target.value)}
            aria-label="Start time"
          />
        </label>
        <label className="details-list-field">
          <span>End time</span>
          <input
            type="time"
            value={endVal}
            disabled={!startVal}
            onChange={(e) => handleEndChange(e.target.value)}
            aria-label="End time"
          />
        </label>
        {startVal && (
          <button
            type="button"
            className="text-btn"
            onClick={() => handleStartChange("")}
          >
            Clear time
          </button>
        )}
      </div>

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
