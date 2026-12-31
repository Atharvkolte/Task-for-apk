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
  addMinutesToTime,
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

function diffMinutesHHMM(startHHMM, endHHMM) {
  if (!startHHMM || !endHHMM) return null;
  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return null;
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) diff += 24 * 60;
  return diff;
}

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
  const initialStart =
    defaultReminder && defaultReminder.includes("T")
      ? defaultReminder.split("T")[1].slice(0, 5)
      : "";
  const initialDur = Number(defaultDuration) || 60;
  const initialEnd = initialStart
    ? addMinutesToTime(initialStart, initialDur).endTime
    : "";

  const [form, setForm] = useState({
    title: "",
    description: "",
    dueDate: initialDue,
    startTime: initialStart,
    endTime: initialEnd,
    reminder: defaultReminder,
    duration: initialDur,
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

  const applyDate = (prev, nextDate) => {
    let nextReminder = prev.reminder;
    if (!nextDate) {
      nextReminder = "";
    } else if (prev.startTime) {
      nextReminder = `${nextDate}T${prev.startTime}`;
    } else if (prev.reminder && prev.reminder.includes("T")) {
      nextReminder = `${nextDate}T${prev.reminder.split("T")[1]}`;
    }
    return {
      ...prev,
      dueDate: nextDate,
      reminder: nextReminder,
      repeat: nextDate ? prev.repeat : "none",
    };
  };

  const setDateQuick = (nextDate) => setForm((prev) => applyDate(prev, nextDate));

  const changeRepeat = (value) =>
    setForm((f) => {
      const next = { ...f, repeat: value };
      return value !== "none" && !f.dueDate ? applyDate(next, todayStr) : next;
    });

  const handleStartTimeChange = (startVal) => {
    if (!startVal) {
      setForm((prev) => ({
        ...prev,
        startTime: "",
        endTime: "",
        reminder: "",
      }));
      return;
    }
    const targetDate = form.dueDate || todayStr;
    const dur = Number(form.duration) || 60;
    const { endTime } = addMinutesToTime(startVal, dur);
    setForm((prev) => ({
      ...prev,
      dueDate: targetDate,
      startTime: startVal,
      endTime,
      reminder: `${targetDate}T${startVal}`,
    }));
  };

  const handleEndTimeChange = (endVal) => {
    setForm((prev) => {
      const start = prev.startTime || "09:00";
      const targetDate = prev.dueDate || todayStr;
      const computedDur = diffMinutesHHMM(start, endVal) ?? (Number(prev.duration) || 60);
      return {
        ...prev,
        dueDate: targetDate,
        startTime: start,
        endTime: endVal,
        duration: computedDur,
        reminder: `${targetDate}T${start}`,
      };
    });
  };

  const handleDurationPreset = (mins) => {
    setForm((prev) => {
      const start = prev.startTime || "18:00";
      const targetDate = prev.dueDate || todayStr;
      const { endTime } = addMinutesToTime(start, mins);
      return {
        ...prev,
        dueDate: targetDate,
        startTime: start,
        endTime,
        duration: mins,
        reminder: `${targetDate}T${start}`,
      };
    });
  };

  const save = (e) => {
    e?.preventDefault();
    if (!form.title.trim()) return;
    const duration = Number(form.duration) || 60;
    const endTime =
      form.endTime ||
      (form.startTime ? addMinutesToTime(form.startTime, duration).endTime : "");

    addTask({
      ...form,
      title: form.title.trim(),
      startTime: form.startTime || null,
      endTime: endTime || null,
      duration,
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
                <span>{form.dueDate ? formatDate(form.dueDate) : "Pick date"}</span>
              </button>

              {calendarOpen && (
                <CalendarPopover
                  dueDate={form.dueDate}
                  reminder={form.reminder}
                  repeat={form.repeat}
                  onChangeDueDate={(val) => setDateQuick(val)}
                  onChangeReminder={(val) => {
                    const start = val && val.includes("T") ? val.split("T")[1].slice(0, 5) : "";
                    const { endTime } = start
                      ? addMinutesToTime(start, form.duration)
                      : { endTime: "" };
                    setForm((f) => ({
                      ...f,
                      dueDate: f.dueDate || (val ? val.slice(0, 10) : ""),
                      startTime: start,
                      endTime,
                      reminder: val,
                    }));
                  }}
                  onChangeRepeat={changeRepeat}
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

          <div className="panel-time-row">
            <label className="panel-time-label" htmlFor="create-task-start">
              Start
            </label>
            <input
              id="create-task-start"
              type="time"
              className="panel-time-input"
              value={form.startTime}
              onChange={(e) => handleStartTimeChange(e.target.value)}
            />

            <label className="panel-time-label" htmlFor="create-task-end">
              End
            </label>
            <input
              id="create-task-end"
              type="time"
              className="panel-time-input"
              value={form.endTime}
              onChange={(e) => handleEndTimeChange(e.target.value)}
            />

            <div className="panel-duration-group" aria-label="Duration">
              {DURATION_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className={`dur-chip ${
                    form.startTime && Number(form.duration) === mins ? "active" : ""
                  }`}
                  onClick={() => handleDurationPreset(mins)}
                >
                  {formatDurationLabel(mins)}
                </button>
              ))}
            </div>
          </div>

          {timeInfo && (
            <div className="panel-time-summary">
              Scheduled: {formatTimeRange(form.reminder, form.duration)} (
              {formatDurationLabel(form.duration)})
            </div>
          )}
        </div>

        <div className="panel-list-row">
          <span className="panel-list-dot" style={{ background: activeListColor.dot }} />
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

        {showMore && (
          <div className="panel-extra">
            <textarea
              className="panel-desc"
              placeholder="Add notes or description..."
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />

            <div className="panel-extra-row">
              <div className="panel-repeat-wrap">
                <label htmlFor="create-task-repeat">Repeat</label>
                <select
                  id="create-task-repeat"
                  value={form.repeat}
                  onChange={(e) => changeRepeat(e.target.value)}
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
                onClick={() => setForm((f) => ({ ...f, starred: !f.starred }))}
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
          <button type="submit" className="primary-btn" disabled={!form.title.trim()}>
            Save task
          </button>
        </div>
      </form>
    </div>
  );
}
