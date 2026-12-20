export const REPEAT_OPTIONS = [
  { value: "none", label: "Does not repeat" },
  { value: "daily", label: "Daily" },
  { value: "weekdays", label: "Weekdays" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

export const iso = (d) => {
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export const parseISODate = (str) => {
  if (!str || typeof str !== "string") return null;
  const datePart = str.slice(0, 10);
  const d = new Date(`${datePart}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const addDays = (date, delta) => {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
  return next;
};

export const startOfWeek = (date, weekStartsOn = 0) => {
  const diff = (date.getDay() - weekStartsOn + 7) % 7;
  return addDays(date, -diff);
};

export const buildCalendarMonth = (year, month, weekStartsOn = 0) => {
  const first = new Date(year, month, 1);
  const gridStart = startOfWeek(first, weekStartsOn);
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i);
    cells.push({
      date: d,
      iso: iso(d),
      day: d.getDate(),
      inMonth: d.getMonth() === month,
      isWeekend: d.getDay() === 0 || d.getDay() === 6,
    });
  }
  return cells;
};

export const parseReminderTime = (reminder) => {
  if (!reminder) return null;

  const dtMatch = reminder.match(/T(\d{2}):(\d{2})/);
  if (dtMatch) {
    const hour24 = Number(dtMatch[1]);
    const minute = Number(dtMatch[2]);
    const period = hour24 >= 12 ? "PM" : "AM";
    const hour12 = hour24 % 12 || 12;
    const minStr = String(minute).padStart(2, "0");
    return {
      hour24,
      minute,
      totalMinutes: hour24 * 60 + minute,
      label: `${hour12}:${minStr} ${period}`,
    };
  }

  const ampmMatch = reminder.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    const rawH = Number(ampmMatch[1]) % 12;
    const minute = Number(ampmMatch[2]);
    const period = ampmMatch[3].toUpperCase();
    const hour24 = period === "PM" ? rawH + 12 : rawH;
    const hour12 = hour24 % 12 || 12;
    const minStr = String(minute).padStart(2, "0");
    return {
      hour24,
      minute,
      totalMinutes: hour24 * 60 + minute,
      label: `${hour12}:${minStr} ${period}`,
    };
  }

  return null;
};

export const getTaskDateISO = (task) => {
  const raw = typeof task?.dueDate === "string" ? task.dueDate.trim() : "";
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return iso(parsed);
  }
  const rem = typeof task?.reminder === "string" ? task.reminder.trim() : "";
  if (/^\d{4}-\d{2}-\d{2}/.test(rem)) {
    return rem.slice(0, 10);
  }
  return "";
};

export const todayISO = () => iso(new Date());

export const isOverdue = (task) => !task.completed && task.dueDate && task.dueDate < todayISO();

export const formatDate = (s) => {
  if (!s) return "";
  const d = new Date(s + "T00:00");
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

// Next due date for a repeating task (starts from today if the old date is empty/past).
export function nextDueDate(current, repeat) {
  const today = todayISO();
  let base = new Date((current || today) + "T00:00");
  if (Number.isNaN(base.getTime())) {
    base = new Date(today + "T00:00");
  }

  const step = {
    daily: () => base.setDate(base.getDate() + 1),
    weekdays: () => {
      do base.setDate(base.getDate() + 1);
      while ([0, 6].includes(base.getDay()));
    },
    weekly: () => base.setDate(base.getDate() + 7),
    monthly: () => base.setMonth(base.getMonth() + 1),
    yearly: () => base.setFullYear(base.getFullYear() + 1),
  }[repeat];

  if (!step) return current || today;

  step();
  while (iso(base) <= today && repeat === "daily") {
    base.setDate(base.getDate() + 1);
  }
  return iso(base);
}

export const formatTime12h = (hhmm) => {
  if (!hhmm || typeof hhmm !== "string") return "";
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return hhmm;
  const h24 = Number(match[1]);
  const min = Number(match[2]);
  if (h24 < 0 || h24 > 23 || min < 0 || min > 59) return hhmm;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(min).padStart(2, "0")} ${period}`;
};

export const addMinutesToTime = (hhmm, minutesToAdd) => {
  if (!hhmm) return { endTime: "", crossesMidnight: false };
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return { endTime: "", crossesMidnight: false };
  const startTotal = Number(match[1]) * 60 + Number(match[2]);
  const delta = Math.max(0, Number(minutesToAdd) || 0);
  const rawEnd = startTotal + delta;
  const crossesMidnight = rawEnd >= 24 * 60;
  const wrapped = rawEnd % (24 * 60);
  const endH = Math.floor(wrapped / 60);
  const endM = wrapped % 60;
  return {
    endTime: `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`,
    crossesMidnight,
  };
};

export const formatDurationLabel = (minutes) => {
  const m = Number(minutes);
  if (!Number.isFinite(m) || m <= 0) return "";
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h && rem) return `${h}h ${rem}m`;
  if (h) return `${h}h`;
  return `${rem}m`;
};

export const formatTimeRange = (startTime, endTimeOrDuration) => {
  if (!startTime) return "";
  const startLabel = formatTime12h(startTime);
  let endTime = "";
  let crossesMidnight = false;
  if (typeof endTimeOrDuration === "number") {
    const res = addMinutesToTime(startTime, endTimeOrDuration);
    endTime = res.endTime;
    crossesMidnight = res.crossesMidnight;
  } else if (typeof endTimeOrDuration === "string" && endTimeOrDuration) {
    endTime = endTimeOrDuration;
    const [sh, sm] = startTime.split(":").map(Number);
    const [eh, em] = endTime.split(":").map(Number);
    crossesMidnight = (eh * 60 + em) <= (sh * 60 + sm);
  }
  if (!endTime) return startLabel;
  return `${startLabel} – ${formatTime12h(endTime)}${crossesMidnight ? " (+1d)" : ""}`;
};