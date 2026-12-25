import {
  addDays,
  addMinutesToTime,
  getTaskDateISO,
  iso,
  nextDueDate,
  parseISODate,
  parseReminderTime,
} from "../../utils/date.js";

export const LIST_COLORS = [
  { bg: "rgba(11, 79, 122, 0.52)", border: "#4da3e0", text: "#8fd3ff", dot: "#4da3e0" },
  { bg: "rgba(42, 110, 79, 0.45)", border: "#36b37e", text: "#8ce9be", dot: "#36b37e" },
  { bg: "rgba(128, 75, 162, 0.45)", border: "#a855f7", text: "#d8b4fe", dot: "#a855f7" },
  { bg: "rgba(146, 94, 24, 0.45)", border: "#f59e0b", text: "#fde68a", dot: "#f59e0b" },
  { bg: "rgba(153, 52, 52, 0.45)", border: "#e5534b", text: "#fca5a5", dot: "#e5534b" },
  { bg: "rgba(20, 118, 122, 0.45)", border: "#2dd4bf", text: "#99f6e4", dot: "#2dd4bf" },
];

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_MINI = ["S", "M", "T", "W", "T", "F", "S"];
export const HOURS = Array.from({ length: 24 }, (_, i) => i);

export function getListColor(lists, listId) {
  const idx = lists.findIndex((l) => l.id === listId);
  return LIST_COLORS[(idx >= 0 ? idx : 0) % LIST_COLORS.length];
}

export function formatHourLabel(hour24) {
  if (hour24 === 0) return "";
  const period = hour24 >= 12 ? "PM" : "AM";
  const h12 = hour24 % 12 || 12;
  return `${h12} ${period}`;
}

export function formatMinutesToLabel(totalMinutes) {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const hour24 = Math.floor(clamped / 60);
  const minute = clamped % 60;
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

export function formatMinutesToDateTimeISO(dateISO, totalMinutes) {
  const clamped = Math.max(0, Math.min(1425, totalMinutes));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${dateISO}T${hh}:${mm}`;
}

export function formatDurationLabel(minutes) {
  const mins = Math.max(15, Number(minutes) || 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

export function formatTimeRange(reminder, duration = 60) {
  const info = parseReminderTime(reminder);
  if (!info) return "";
  const dur = Math.max(15, Number(duration) || 60);
  const endMinutes = Math.min(1440, info.totalMinutes + dur);
  const endLabel =
    endMinutes === 1440 ? "12:00 AM" : formatMinutesToLabel(endMinutes);
  return `${info.label} – ${endLabel}`;
}

export function formatSlotTimeISO(dateISO, hour24, minute = 0) {
  return `${dateISO}T${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function computeTimedEventLayout(timedTasks) {
  const items = timedTasks
    .map((task) => {
      const info = parseReminderTime(task.reminder);
      const start = info ? info.totalMinutes : 0;
      const dur = Math.max(15, Number(task.duration) || 60);
      const end = Math.min(1440, start + dur);
      return { task, info, start, end, dur };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const clusters = [];
  let activeCluster = [];
  let clusterEnd = -1;

  for (const item of items) {
    if (activeCluster.length === 0 || item.start < clusterEnd) {
      activeCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.end);
    } else {
      clusters.push(activeCluster);
      activeCluster = [item];
      clusterEnd = item.end;
    }
  }
  if (activeCluster.length > 0) clusters.push(activeCluster);

  const positioned = [];
  for (const cluster of clusters) {
    const colEnds = [];
    for (const item of cluster) {
      let col = colEnds.findIndex((endMin) => endMin <= item.start);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.end);
      } else {
        colEnds[col] = item.end;
      }
      item.col = col;
    }
    const totalCols = Math.max(1, colEnds.length);
    for (const item of cluster) {
      positioned.push({ ...item, totalCols });
    }
  }
  return positioned;
}

export function formatToolbarTitle(viewMode, anchorDate, weekDays) {
  if (viewMode === "month") {
    return anchorDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }
  if (viewMode === "day") {
    return anchorDate.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }
  if (viewMode === "schedule") {
    return "Schedule";
  }

  const start = weekDays[0];
  const end = weekDays[6];
  const sameMonth = start.getMonth() === end.getMonth();
  const sameYear = start.getFullYear() === end.getFullYear();

  if (sameMonth) {
    const month = start.toLocaleDateString(undefined, { month: "long" });
    return `${month} ${start.getDate()} – ${end.getDate()}, ${end.getFullYear()}`;
  }
  if (sameYear) {
    const s = start.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const e = end.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return `${s} – ${e}, ${end.getFullYear()}`;
  }
  const s = start.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const e = end.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return `${s} – ${e}`;
}

export function sortDayTasks(dayTasks) {
  return [...dayTasks].sort((a, b) => {
    const ta = parseReminderTime(a.reminder);
    const tb = parseReminderTime(b.reminder);
    if (ta && !tb) return -1;
    if (!ta && tb) return 1;
    if (ta && tb) return ta.totalMinutes - tb.totalMinutes;
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

export function formatMinutesToSlotISO(dateISO, totalMinutes) {
  const clamped = Math.max(0, Math.min(1425, totalMinutes));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${dateISO}T${hh}:${mm}`;
}

export function rescheduleTaskPatch(task, targetISO, targetHour = null, targetMinutes = null) {
  const prevTime = parseReminderTime(task.reminder);
  let nextReminder = "";

  if (typeof targetMinutes === "number" && !Number.isNaN(targetMinutes)) {
    nextReminder = formatMinutesToSlotISO(targetISO, targetMinutes);
  } else if (targetHour !== null) {
    nextReminder = formatSlotTimeISO(targetISO, targetHour);
  } else if (prevTime) {
    const hh = String(prevTime.hour24).padStart(2, "0");
    const mm = String(prevTime.minute).padStart(2, "0");
    nextReminder = `${targetISO}T${hh}:${mm}`;
  }

  const startTime = nextReminder ? nextReminder.slice(11, 16) : null;
  const duration = Math.max(15, Number(task?.duration) || 60);
  const endTime = startTime ? addMinutesToTime(startTime, duration).endTime : null;

  return {
    dueDate: targetISO,
    reminder: nextReminder,
    startTime,
    endTime,
    reminded: false,
  };
}

// shortcut: caps recurrence lookup at 500 steps, so very old daily tasks may miss far-future ranges;
// upgrade to date math if that becomes a real case.
export function expandRecurringTasks(tasks, rangeStartISO, rangeDays) {
  const startDate = parseISODate(rangeStartISO);
  if (!startDate) return [];
  const rangeEndISO = iso(addDays(startDate, rangeDays));
  const extra = [];

  for (const task of tasks) {
    if (!task.repeat || task.repeat === "none") continue;
    let cursor = getTaskDateISO(task);
    if (!cursor) continue;

    for (let i = 0; i < 500; i++) {
      const next = nextDueDate(cursor, task.repeat);
      if (!next || next === cursor || next > rangeEndISO) break;
      if (next >= rangeStartISO) {
        const reminder = /^\d{4}-\d{2}-\d{2}/.test(task.reminder || "")
          ? `${next}${task.reminder.slice(10)}`
          : task.reminder;
        extra.push({ ...task, dueDate: next, reminder: reminder || "" });
      }
      cursor = next;
    }
  }
  return extra;
}

export function groupTasksByDate(tasks) {
  const map = new Map();
  const seen = new Set();
  for (const t of tasks) {
    const dateISO = getTaskDateISO(t);
    if (!dateISO) continue;
    const key = `${dateISO}|${t.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!map.has(dateISO)) map.set(dateISO, []);
    map.get(dateISO).push(t);
  }
  return map;
}

export function formatScheduleDayHeading(dateISO, todayStr) {
  const d = parseISODate(dateISO);
  if (!d) return dateISO;
  const weekday = d.toLocaleDateString(undefined, { weekday: "short" });
  const dateLabel = d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  if (dateISO === todayStr) return { main: "Today", sub: `${weekday}, ${dateLabel}` };
  return { main: weekday, sub: dateLabel };
}
