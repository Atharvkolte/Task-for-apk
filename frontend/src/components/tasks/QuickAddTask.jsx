// Streamlined inline "Add task" bar with 1-click date chips and optional calendar popover.
import { useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import { PlusCircleIcon, CalendarIcon } from "../common/Icons.jsx";
import { addDays, formatDate, iso, parseReminderTime, todayISO } from "../../utils/date.js";
import CalendarPopover from "./CalendarPopover.jsx";
import "./QuickAddTask.css";

export default function QuickAddTask({ listId, defaultDate = "" }) {
  const { addTask } = useTasks();
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState(defaultDate);
  const [reminder, setReminder] = useState("");
  const [repeat, setRepeat] = useState("none");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const todayStr = todayISO();
  const changeDate = (value) => {
    setDueDate(value);
    if (!value) setRepeat("none");
  };
  const changeRepeat = (value) => {
    setRepeat(value);
    if (value !== "none" && !dueDate) setDueDate(todayStr);
  };

  const tomorrowStr = iso(addDays(new Date(), 1));
  const hasSchedule = Boolean(dueDate || reminder || repeat !== "none");
  const timeInfo = parseReminderTime(reminder);
  const expanded = focused || calendarOpen || hasSchedule || Boolean(title.trim());

  const submit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;

    addTask({
      title: title.trim(),
      listId,
      dueDate,
      reminder,
      duration: 60,
      reminded: false,
      repeat,
    });

    setTitle("");
    setDueDate(defaultDate);
    setReminder("");
    setRepeat("none");
    setCalendarOpen(false);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 260);
  };

  return (
    <form
      className={`quick-add ${expanded ? "focused" : ""} ${justAdded ? "added" : ""}`}
      onSubmit={submit}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setFocused(false);
        }
      }}
    >
      <div className="quick-add-main">
        <span className="quick-add-icon" aria-hidden="true">
          <PlusCircleIcon />
        </span>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add task"
          aria-label="Add task"
        />

        <div className="quick-add-actions">
          <button
            type="button"
            className={`icon-btn ${hasSchedule ? "set" : ""} ${calendarOpen ? "active" : ""}`}
            onClick={() => setCalendarOpen((prev) => !prev)}
            title="Schedule date, time, or repeat"
            aria-label="Schedule"
          >
            <CalendarIcon />
          </button>
        </div>
      </div>

      {calendarOpen && (
        <div className="quick-add-popover-wrap">
          <CalendarPopover
            dueDate={dueDate}
            reminder={reminder}
            repeat={repeat}
            onChangeDueDate={changeDate}
            onChangeReminder={(val) => {
              setReminder(val);
              if (val && !dueDate) setDueDate(val.slice(0, 10));
            }}
            onChangeRepeat={changeRepeat}
            onClose={() => setCalendarOpen(false)}
          />
        </div>
      )}

      {expanded && (
        <div className="quick-add-footer">
          <div className="quick-add-chips">
            <button
              type="button"
              className={`qa-chip ${dueDate === todayStr ? "active" : ""}`}
              onClick={() => changeDate(dueDate === todayStr ? "" : todayStr)}
            >
              Today
            </button>
            <button
              type="button"
              className={`qa-chip ${dueDate === tomorrowStr ? "active" : ""}`}
              onClick={() => changeDate(dueDate === tomorrowStr ? "" : tomorrowStr)}
            >
              Tomorrow
            </button>
            {dueDate && dueDate !== todayStr && dueDate !== tomorrowStr && (
              <span className="qa-chip active">
                {formatDate(dueDate)}
                {timeInfo ? ` · ${timeInfo.label}` : ""}
              </span>
            )}
            {dueDate && (
              <button
                type="button"
                className="qa-chip clear"
                onClick={() => {
                  setDueDate("");
                  setReminder("");
                  setRepeat("none");
                }}
              >
                Clear
              </button>
            )}
          </div>

          <button
            type="submit"
            className="primary-btn quick-add-submit"
            disabled={!title.trim()}
          >
            Add task
          </button>
        </div>
      )}
    </form>
  );
}
