// One task row: click row to open dropdown, live rename title as you type or press Enter.
import { useEffect, useRef, useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import { StarIcon, AlertIcon, CalendarIcon, BellIcon, RepeatIcon, TrashIcon } from "../common/Icons.jsx";
import DeleteTaskDialog from "../tasks/DeleteTaskDialog.jsx";
import TaskNoteButton from "./TaskNoteButton.jsx";
import TaskDetails from "./TaskDetails.jsx";
import TaskCheckButton from "./TaskCheckButton.jsx";
import CalendarPopover from "./CalendarPopover.jsx";
import { isOverdue, formatDate } from "../../utils/date.js";
import { formatTimeRange } from "../calendar/calendarUtils.js";
import "./TaskItem.css";

export default function TaskItem({ task, handle }) {
  const { toggleTask, updateTask } = useTasks();
  const [open, setOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title || "");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [menuAbove, setMenuAbove] = useState(false);
  const actionsRef = useRef(null);
  useEffect(() => {
    if (!actionsOpen) return;
    const close = (event) => {
      if (!actionsRef.current?.contains(event.target)) setActionsOpen(false);
    };
    const escape = (event) => { if (event.key === "Escape") setActionsOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [actionsOpen]);
  const canDrag =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    navigator.maxTouchPoints === 0 &&
    !window.matchMedia("(pointer: coarse)").matches;

  useEffect(() => {
    setTitleDraft(task.title || "");
  }, [task.title]);

  const overdue = isOverdue(task);
  const hasSchedule = Boolean(task.dueDate || task.reminder || (task.repeat && task.repeat !== "none"));

  const handleTitleChange = (e) => {
    const nextVal = e.target.value;
    setTitleDraft(nextVal);
    if (nextVal.trim()) {
      updateTask(task.id, { title: nextVal });
    }
  };

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(task.title || "");
      return;
    }
    if (trimmed !== task.title) {
      updateTask(task.id, { title: trimmed });
    } else {
      setTitleDraft(trimmed);
    }
  };

  const handleCloseDetails = () => {
    commitTitle();
    setOpen(false);
  };

  const handleDragStart = (e) => {
    setDragging(true);
    e.dataTransfer.setData("application/x-taskly-task", String(task.id));
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(
      "text/plain",
      JSON.stringify({
        taskId: task.id,
        fromListId: task.listId,
      })
    );
  };

  const handleDragEnd = () => {
    setDragging(false);
  };

  return (
    <div
      draggable={canDrag && !open && !calendarOpen && !confirmDeleteOpen}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      className={`task ${task.completed ? "completed" : ""} ${open ? "open" : ""} ${dragging ? "dragging" : ""}`}
    >
      <div
        className="task-row"
        onClick={() => {
          if (open) {
            handleCloseDetails();
          } else {
            setTitleDraft(task.title || "");
            setOpen(true);
          }
        }}
      >
        {handle}
        <TaskCheckButton checked={task.completed} onToggle={() => toggleTask(task.id)} />

        <div className="task-summary">
          {open ? (
            <input
              type="text"
              className="task-inline-input"
              value={titleDraft}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={handleTitleChange}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitTitle();
                  setOpen(false);
                } else if (e.key === "Escape") {
                  setTitleDraft(task.title || "");
                  setOpen(false);
                }
              }}
              aria-label="Rename task"
            />
          ) : (
            <span className="task-title">{task.title}</span>
          )}

          <span className="badges">
            {task.priority > 0 && <span className="badge task-priority">Priority {task.priority}</span>}
            {overdue && (
              <span className="badge overdue" title="Overdue">
                <AlertIcon /> Overdue
              </span>
            )}
            {task.dueDate && !overdue && (
              <span className="badge">
                {formatDate(task.dueDate)}
              </span>
            )}
            {task.reminder && (
              <span className="badge">
                <BellIcon /> {formatTimeRange(task.reminder, task.duration || 60)}
              </span>
            )}
            {task.repeat !== "none" && (
              <span className="badge">
                <RepeatIcon />
              </span>
            )}
            {task.subtasks.length > 0 && (
              <span className="badge">
                {task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}
              </span>
            )}
          </span>
        </div>

        <div className="row-actions" ref={actionsRef} onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`row-cal-btn ${hasSchedule ? "set" : ""} ${calendarOpen ? "open" : ""}`}
            aria-label="Schedule date"
            title="Schedule date"
            onClick={() => { setActionsOpen(false); setCalendarOpen((prev) => !prev); }}
          >
            <CalendarIcon />
          </button>

          <button
            type="button"
            className="mobile-task-more"
            aria-label="More task actions"
            aria-expanded={actionsOpen}
            onClick={event => {
              const rect = event.currentTarget.getBoundingClientRect();
              setMenuAbove(window.innerHeight - rect.bottom < 170 && rect.top > 170);
              setCalendarOpen(false);
              setActionsOpen(prev => !prev);
            }}
          >⋯</button>
          <div className={actionsOpen ? "mobile-task-menu" : "task-secondary-actions"} data-above={menuAbove}>
            <TaskNoteButton task={task} onChoose={() => { setActionsOpen(false); setCalendarOpen(false); }} />
            <button
              type="button"
              className="row-delete-btn"
              aria-label="Delete task"
              title="Delete task"
              onClick={() => {
                setActionsOpen(false);
                setCalendarOpen(false);
                setConfirmDeleteOpen(true);
              }}
            >
              <TrashIcon /><span>Delete</span>
            </button>
            <button
              type="button"
              className={`star ${task.starred ? "on" : ""}`}
              aria-label={task.starred ? "Unstar" : "Star"}
              onClick={() => { updateTask(task.id, { starred: !task.starred }); setActionsOpen(false); }}
            >
              <StarIcon /><span>{task.starred ? "Unstar" : "Star"}</span>
            </button>
          </div>

          {calendarOpen && (
            <CalendarPopover
              dueDate={task.dueDate || ""}
              reminder={task.reminder || ""}
              repeat={task.repeat || "none"}
              onChangeDueDate={(val) => {
                let nextReminder = task.reminder || "";
                if (!val) {
                  nextReminder = "";
                } else if (nextReminder.includes("T")) {
                  nextReminder = `${val}T${nextReminder.split("T")[1]}`;
                }
                const startTime = nextReminder && nextReminder.includes("T") ? nextReminder.slice(11, 16) : null;
                updateTask(task.id, {
                  dueDate: val,
                  reminder: nextReminder,
                  startTime,
                  ...(!startTime ? { endTime: null } : {}),
                  reminded: false,
                });
              }}
              onChangeReminder={(val) => {
                const startTime = val && val.includes("T") ? val.slice(11, 16) : null;
                updateTask(task.id, {
                  dueDate: task.dueDate || (val && val.includes("T") ? val.slice(0, 10) : ""),
                  reminder: val,
                  startTime,
                  ...(!startTime ? { endTime: null } : {}),
                  reminded: false,
                });
              }}
              onChangeRepeat={(val) => updateTask(task.id, { repeat: val })}
              onClose={() => setCalendarOpen(false)}
            />
          )}
        </div>
      </div>

      {open && <TaskDetails onDelete={() => setConfirmDeleteOpen(true)} task={task} onClose={handleCloseDetails} />}

      {confirmDeleteOpen && <DeleteTaskDialog task={task}
        onCancel={() => setConfirmDeleteOpen(false)}
        onDeleted={() => setConfirmDeleteOpen(false)} />}
    </div>
  );
}
