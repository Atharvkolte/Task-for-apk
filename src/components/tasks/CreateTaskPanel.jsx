// Streamlined task creation modal: simple by default, expandable for extra details.
import { useEffect, useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import {
  CloseIcon,
  CalendarIcon,
  ChevronIcon,
  StarIcon,
} from "../common/Icons.jsx";
import {
  REPEAT_OPTIONS,
  addDays,
  formatDate,
  iso,
  parseReminderTime,
  todayISO,
} from "../../utils/date.js";
import CalendarPopover from "./CalendarPopover.jsx";
import {
  formatDurationLabel,
  formatTimeRange,
  getListColor,
} from "../calendar/calendarUtils.js";
import "./CreateTaskPanel.css";

const DURATION_PRESETS = [30, 60, 90, 120, 180];

export default function CreateTaskPanel({
  onClose,
  defaultList,
  defaultDueDate,
  defaultReminder = "",
  defaultDuration = 60,
}) {
  const { lists, addTask } = useTasks();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [showMore, setShowMore] = useState(false);

  const initialDue = defaultDueDate !== undefined ? defaultDueDate : todayISO();
  const [form, setForm] = useState({
    title: "",
    description: "",
    dueDate: initialDue,
    reminder: defaultReminder,
    duration: Number(defaultDuration) || 60,
    repeat: "none",
    starred: false,
    listId: defaultList || lists[0]?.id || "my-tasks",
  });

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (calendarOpen) setCalendarOpen(false);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [calendarOpen, onClose]);

  const todayStr = todayISO();
  const tomorrowStr = iso(addDays(new Date(), 1));
  const timeInfo = parseReminderTime(form.reminder);

  const setDateQuick = (nextDate) => {
    setForm((prev) => {
      let nextReminder = prev.reminder;
      if (!nextDate) {
        nextReminder = "";
      } else if (prev.reminder && prev.reminder.includes("T")) {
        nextReminder = `${nextDate}T${prev.reminder.split("T")[1]}`;
      }
      return { ...prev, dueDate: nextDate, reminder: nextReminder };
    });
  };

  const handleTimeInputChange = (timeVal) => {
    if (!timeVal) {
      setForm((prev) => ({ ...prev, reminder: "" }));
      return;
    }
    const targetDate = form.dueDate || todayStr;
    setForm((prev) => ({
      ...prev,
      dueDate: targetDate,
      reminder: `${targetDate}T${timeVal}`,
    }));
  };

  const currentTimeValue =
    form.reminder && form.reminder.includes("T")
      ? form.reminder.split("T")[1].slice(0, 5)
      : "";

  const save = (e) => {
    e?.preventDefault();
    if (!form.title.trim()) return;
    addTask({
      ...form,
      title: form.title.trim(),
      duration: Number(form.duration) || 60,
    });
    onClose();
  };

  const activeListColor = getListColor(lists, form.listId);

  return (
    <div className="overlay" onClick={onClose}>
      <form
        className="panel simple-panel"
        onClick={(e) => e.stopPropagation()}
        onSubmit={save}
      >
        <div className="panel-top-row">
          <span className="panel-heading">New task</span>
          <button
            type="button"
            className="close-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>

        <input
          className="panel-title"
          autoFocus
          placeholder="What do you want to do?"
          value={form.title}
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
        />

        {/* Simple 1-tap Date Chips */}
        <div className="panel-chips-section">
          <div className="panel-chips-row">
            <button
              type="button"
              className={`quick-chip ${form.dueDate === todayStr ? "active" : ""}`}
              onClick={() => setDateQuick(form.dueDate === todayStr ? "" : todayStr)}
            >
              Today
            </button>
            <button
              type="button"
              className={`quick-chip ${form.dueDate === tomorrowStr ? "active" : ""}`}
              onClick={() =>
                setDateQuick(form.dueDate === tomorrowStr ? "" : tomorrowStr)
              }
            >
              Tomorrow
            </button>
            <div className="panel-popover-wrap">
              <button
                type="button"
                className={`quick-chip icon-chip ${
                  form.dueDate &&
                  form.dueDate !== todayStr &&
                  form.dueDate !== tomorrowStr
                    ? "active"
                    : ""
                } ${calendarOpen ? "open" : ""}`}
                onClick={() => setCalendarOpen((prev) => !prev)}
              >
                <CalendarIcon />
                <span>
                  {form.dueDate ? formatDate(form.dueDate) : "Pick date"}
                </span>
              </button>

              {calendarOpen && (
                <CalendarPopover
                  dueDate={form.dueDate}
                  reminder={form.reminder}
                  repeat={form.repeat}
                  onChangeDueDate={(val) =>
                    setForm((f) => ({ ...f, dueDate: val }))
                  }
                  onChangeReminder={(val) =>
                    setForm((f) => ({
                      ...f,
                      dueDate: f.dueDate || (val ? val.slice(0, 10) : ""),
                      reminder: val,
                    }))
                  }
                  onChangeRepeat={(val) =>
                    setForm((f) => ({ ...f, repeat: val }))
                  }
                  onClose={() => setCalendarOpen(false)}
                />
              )}
            </div>

            {form.dueDate && (
              <button
                type="button"
                className="quick-chip clear-chip"
                onClick={() => setDateQuick("")}
              >
                No date
              </button>
            )}
          </div>

          {/* Simple Time + Duration row */}
          <div className="panel-time-row">
            <label className="panel-time-label" htmlFor="create-task-time">
              Time
            </label>
            <input
              id="create-task-time"
              type="time"
              className="panel-time-input"
              value={currentTimeValue}
              onChange={(e) => handleTimeInputChange(e.target.value)}
            />

            {timeInfo ? (
              <div className="panel-duration-group" aria-label="Duration">
                {DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className={`dur-chip ${
                      Number(form.duration) === mins ? "active" : ""
                    }`}
                    onClick={() => setForm((f) => ({ ...f, duration: mins }))}
                  >
                    {formatDurationLabel(mins)}
                  </button>
                ))}
              </div>
            ) : (
              <span className="panel-time-hint">
                Optional — set time &amp; duration for hourly calendar block
              </span>
            )}
          </div>

          {timeInfo && (
            <div className="panel-time-summary">
              Scheduled: {formatTimeRange(form.reminder, form.duration)} (
              {formatDurationLabel(form.duration)})
            </div>
          )}
        </div>

        {/* Clean List Selector */}
        <div className="panel-list-row">
          <span
            className="panel-list-dot"
            style={{ background: activeListColor.dot }}
          />
          <select
            className="panel-list-select"
            value={form.listId}
            onChange={(e) => setForm((f) => ({ ...f, listId: e.target.value }))}
            aria-label="List"
          >
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`panel-more-toggle ${showMore ? "open" : ""}`}
            onClick={() => setShowMore((prev) => !prev)}
          >
            <span>{showMore ? "Hide details" : "+ More details"}</span>
            <ChevronIcon />
          </button>
        </div>

        {/* Progressive Disclosure: Extra fields only when needed */}
        {showMore && (
          <div className="panel-extra">
            <textarea
              className="panel-desc"
              placeholder="Add notes or description..."
              rows={2}
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
            />

            <div className="panel-extra-row">
              <div className="panel-repeat-wrap">
                <label htmlFor="create-task-repeat">Repeat</label>
                <select
                  id="create-task-repeat"
                  value={form.repeat}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, repeat: e.target.value }))
                  }
                >
                  {REPEAT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                className={`quick-chip star-chip ${form.starred ? "active" : ""}`}
                onClick={() =>
                  setForm((f) => ({ ...f, starred: !f.starred }))
                }
              >
                <StarIcon />
                <span>{form.starred ? "Starred" : "Star"}</span>
              </button>
            </div>
          </div>
        )}

        <div className="panel-actions">
          <button type="button" className="text-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="primary-btn"
            disabled={!form.title.trim()}
          >
            Save task
          </button>
        </div>
      </form>
    </div>
  );
}
