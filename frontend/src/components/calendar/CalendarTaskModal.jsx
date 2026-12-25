import { useEffect, useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import { REPEAT_OPTIONS, formatDate, parseReminderTime, todayISO } from "../../utils/date.js";
import {
  CalendarIcon,
  CloseIcon,
  StarIcon,
  TrashIcon,
  CheckIcon,
} from "../common/Icons.jsx";
import CalendarPopover from "../tasks/CalendarPopover.jsx";
import ConfirmDialog from "../common/ConfirmDialog.jsx";
import { getListColor, formatDurationLabel, formatTimeRange } from "./calendarUtils.js";
import "./CalendarTaskModal.css";

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120, 180];

export default function CalendarTaskModal({ taskId, onClose }) {
  const { tasks, lists, toggleTask, updateTask, deleteTask, addSubtask, toggleSubtask } =
    useTasks();

  const task = tasks.find((t) => t.id === taskId);
  const [titleDraft, setTitleDraft] = useState(task?.title || "");
  const [descDraft, setDescDraft] = useState(task?.description || "");
  const [subDraft, setSubDraft] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitleDraft(task.title || "");
    setDescDraft(task.description || "");
  }, [task?.id, task?.title, task?.description]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !calendarOpen && !confirmDelete) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [calendarOpen, confirmDelete, onClose]);

  if (!task) return null;

  const list = lists.find((l) => l.id === task.listId);
  const color = getListColor(lists, task.listId);
  const timeInfo = parseReminderTime(task.reminder);
  const repeatLabel = REPEAT_OPTIONS.find((o) => o.value === task.repeat)?.label;

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(task.title || "");
      return;
    }
    if (trimmed !== task.title) {
      updateTask(task.id, { title: trimmed });
    }
  };

  const commitDescription = () => {
    if (descDraft !== (task.description || "")) {
      updateTask(task.id, { description: descDraft });
    }
  };

  const changeTaskDate = (date) => {
    if (!date) {
      updateTask(task.id, { dueDate: "", startTime: null, endTime: null, reminder: "", reminded: false, repeat: "none" });
      return;
    }
    const reminder = task.reminder || "";
    const nextReminder = reminder.includes("T") ? `${date}${reminder.slice(10)}` : reminder;
    updateTask(task.id, {
      dueDate: date,
      ...(reminder.includes("T")
        ? { reminder: nextReminder, startTime: nextReminder.slice(11, 16) }
        : {}),
      reminded: false,
    });
  };

  const changeTaskReminder = (reminder) => {
    const reminderDate = /^\d{4}-\d{2}-\d{2}T/.test(reminder)
      ? reminder.slice(0, 10)
      : "";
    const startTime = /^\d{4}-\d{2}-\d{2}T/.test(reminder) ? reminder.slice(11, 16) : null;
    updateTask(task.id, {
      reminder,
      startTime,
      ...(!startTime ? { endTime: null } : {}),
      ...(reminderDate ? { dueDate: reminderDate } : {}),
      reminded: false,
    });
  };

  const changeTaskRepeat = (val) => {
    const needsDate = val !== "none" && !task.dueDate;
    updateTask(task.id, { repeat: val, ...(needsDate ? { dueDate: todayISO() } : {}) });
  };

  const handleAddSubtask = (e) => {
    e.preventDefault();
    const trimmed = subDraft.trim();
    if (!trimmed) return;
    addSubtask(task.id, trimmed);
    setSubDraft("");
  };

  const handleClose = () => {
    commitTitle();
    commitDescription();
    onClose();
  };

  return (
    <div
      className="cal-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Task details"
    >
      <div className="cal-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="cal-modal-top">
          <span
            className="cal-modal-list-pill"
            style={{
              background: color.bg,
              borderColor: color.border,
              color: color.text,
            }}
          >
            <span className="cal-modal-list-dot" style={{ background: color.dot }} />
            {list?.name || "My Tasks"}
          </span>

          <div className="cal-modal-top-actions">
            <button
              type="button"
              className={`cal-modal-icon-btn star-btn ${task.starred ? "on" : ""}`}
              aria-label={task.starred ? "Unstar task" : "Star task"}
              title={task.starred ? "Starred" : "Star"}
              onClick={() => updateTask(task.id, { starred: !task.starred })}
            >
              <StarIcon />
            </button>
            <button
              type="button"
              className="cal-modal-icon-btn danger-btn"
              aria-label="Delete task"
              title="Delete task"
              onClick={() => {
                setCalendarOpen(false);
                setConfirmDelete(true);
              }}
            >
              <TrashIcon />
            </button>
            <button
              type="button"
              className="cal-modal-icon-btn"
              aria-label="Close"
              title="Close"
              onClick={handleClose}
            >
              <CloseIcon />
            </button>
          </div>
        </div>

        <div className="cal-modal-title-row">
          <button
            type="button"
            className={`check ${task.completed ? "checked-state" : ""}`}
            aria-label={task.completed ? "Mark incomplete" : "Complete task"}
            onClick={() => toggleTask(task.id)}
          >
            {task.completed && <CheckIcon size={11} />}
          </button>
          <input
            type="text"
            className={`cal-modal-title-input ${task.completed ? "completed" : ""}`}
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitTitle();
                e.currentTarget.blur();
              }
            }}
            aria-label="Task title"
          />
        </div>

        <div className="cal-modal-schedule-row">
          <button
            type="button"
            className={`cal-modal-schedule-btn ${calendarOpen ? "open" : ""}`}
            onClick={() => setCalendarOpen((prev) => !prev)}
          >
            <CalendarIcon />
            <span>
              {task.dueDate ? formatDate(task.dueDate) : "No date"}
              {timeInfo
                ? ` · ${formatTimeRange(task.reminder, task.duration || 60)}`
                : ""}
              {task.repeat && task.repeat !== "none" ? ` · ${repeatLabel || task.repeat}` : ""}
            </span>
          </button>

          {timeInfo && (
            <label className="cal-modal-duration-field">
              <span>Duration</span>
              <select
                value={Number(task.duration) || 60}
                onChange={(e) =>
                  updateTask(task.id, { duration: Number(e.target.value) })
                }
                aria-label="Task duration"
              >
                {DURATION_PRESETS.map((m) => (
                  <option key={m} value={m}>
                    {formatDurationLabel(m)}
                  </option>
                ))}
                {!DURATION_PRESETS.includes(Number(task.duration) || 60) && (
                  <option value={Number(task.duration)}>
                    {formatDurationLabel(task.duration)}
                  </option>
                )}
              </select>
            </label>
          )}

          <select
            className="cal-modal-list-select"
            value={task.listId}
            onChange={(e) => updateTask(task.id, { listId: e.target.value })}
            aria-label="Task list"
          >
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>

          {calendarOpen && (
            <div className="cal-modal-popover-anchor">
              <CalendarPopover
                dueDate={task.dueDate || ""}
                reminder={task.reminder || ""}
                repeat={task.repeat || "none"}
                onChangeDueDate={changeTaskDate}
                onChangeReminder={changeTaskReminder}
                onChangeRepeat={changeTaskRepeat}
                onClose={() => setCalendarOpen(false)}
              />
            </div>
          )}
        </div>

        <textarea
          className="cal-modal-desc"
          rows={3}
          value={descDraft}
          onChange={(e) => setDescDraft(e.target.value)}
          onBlur={commitDescription}
          placeholder="Add description"
          aria-label="Task description"
        />

        <div className="cal-modal-subtasks">
          {(task.subtasks || []).map((s) => (
            <div key={s.id} className={`cal-modal-subtask ${s.done ? "completed" : ""}`}>
              <button
                type="button"
                className={`check small ${s.done ? "checked-state" : ""}`}
                onClick={() => toggleSubtask(task.id, s.id)}
                aria-label="Toggle subtask"
              />
              <span>{s.title}</span>
            </div>
          ))}
          <form onSubmit={handleAddSubtask} className="cal-modal-subtask-form">
            <input
              type="text"
              value={subDraft}
              onChange={(e) => setSubDraft(e.target.value)}
              placeholder="Add subtask"
            />
          </form>
        </div>

        <div className="cal-modal-footer">
          <button
            type="button"
            className="text-btn"
            onClick={() => toggleTask(task.id)}
          >
            {task.completed ? "Mark incomplete" : "Mark completed"}
          </button>
          <button type="button" className="primary-btn" onClick={handleClose}>
            Done
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete task?"
        message={`Are you sure you want to delete "${task.title || "this task"}"?`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          deleteTask(task.id);
          onClose();
        }}
      />
    </div>
  );
}
