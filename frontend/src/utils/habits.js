import { addDays, iso, todayISO } from "./date.js";

export const HABIT_COLORS = [
  { id: "blue", label: "Sky Blue", hex: "#4da3e0", soft: "rgba(77, 163, 224, 0.2)" },
  { id: "emerald", label: "Emerald", hex: "#36b37e", soft: "rgba(54, 179, 126, 0.2)" },
  { id: "purple", label: "Lavender", hex: "#a855f7", soft: "rgba(168, 85, 247, 0.2)" },
  { id: "amber", label: "Amber", hex: "#f59e0b", soft: "rgba(245, 158, 11, 0.2)" },
  { id: "coral", label: "Coral", hex: "#e5534b", soft: "rgba(229, 83, 75, 0.2)" },
  { id: "teal", label: "Teal", hex: "#2dd4bf", soft: "rgba(45, 212, 191, 0.2)" },
];

export const HABIT_EMOJIS = ["🔥", "💻", "📚", "💧", "🏃", "🧘", "✍️", "🥗", "🛌", "🎯"];

export function getHabitColor(colorId) {
  if (/^#[0-9a-f]{6}$/i.test(colorId)) return { hex: colorId, soft: colorId + "33" };
  return HABIT_COLORS.find((c) => c.id === colorId) || HABIT_COLORS[0];
}

export function getHabitProgress(habit, dateISO) {
  const raw = habit.logs?.[dateISO] || 0;
  const target = habit.type === "check" ? 1 : Math.max(habit.type === "timer" ? 1 / 60 : 1, Number(habit.target) || 1);
  const ratio = Math.min(1, raw / target);
  const completed = raw >= target;
  return { value: habit.type === "count" ? Math.min(raw, target) : raw, target, ratio, completed };
}

export function getHeatLevel(ratio) {
  if (ratio <= 0) return 0;
  if (ratio < 0.35) return 1;
  if (ratio < 0.7) return 2;
  if (ratio < 1) return 3;
  return 4;
}

const PROGRESS_STOPS = [
  { at: 0.0, rgb: [77, 163, 224] }, // Sky Blue #4da3e0
  { at: 0.35, rgb: [168, 85, 247] }, // Purple #a855f7
  { at: 0.7, rgb: [245, 158, 11] }, // Amber #f59e0b
  { at: 1.0, rgb: [54, 179, 126] }, // Emerald #36b37e
];

export function getProgressiveColor(ratio) {
  const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
  let lower = PROGRESS_STOPS[0];
  let upper = PROGRESS_STOPS[PROGRESS_STOPS.length - 1];

  for (let i = 0; i < PROGRESS_STOPS.length - 1; i++) {
    if (clamped >= PROGRESS_STOPS[i].at && clamped <= PROGRESS_STOPS[i + 1].at) {
      lower = PROGRESS_STOPS[i];
      upper = PROGRESS_STOPS[i + 1];
      break;
    }
  }

  const span = upper.at - lower.at || 1;
  const t = (clamped - lower.at) / span;
  const r = Math.round(lower.rgb[0] + (upper.rgb[0] - lower.rgb[0]) * t);
  const g = Math.round(lower.rgb[1] + (upper.rgb[1] - lower.rgb[1]) * t);
  const b = Math.round(lower.rgb[2] + (upper.rgb[2] - lower.rgb[2]) * t);

  return {
    hex: `rgb(${r}, ${g}, ${b})`,
    soft: `rgba(${r}, ${g}, ${b}, 0.22)`,
    glow: `rgba(${r}, ${g}, ${b}, 0.35)`,
  };
}

export function formatMinutesNumber(minutes) {
  const val = Number(minutes) || 0;
  if (val <= 0) return "0";
  if (val < 0.1) return "0.1";
  if (val < 10) return String(Number(val.toFixed(1)));
  return String(Math.round(val));
}

export function formatCellValue(habit, value) {
  if (!value || value <= 0) return "";
  if (habit.type === "count") return String(Number(value.toFixed(1)));
  if (habit.type === "timer") return formatMinutesNumber(value);
  return "";
}

export function formatLoggedMinutes(minutes) {
  const totalSec = Math.max(0, Math.round((Number(minutes) || 0) * 60));
  if (totalSec === 0) return "0m";
  if (totalSec < 60) return `${totalSec}s`;

  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (hours > 0) {
    return [`${hours}h`, mins && `${mins}m`, secs && `${secs}s`].filter(Boolean).join(" ");
  }
  if (secs > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${mins}m`;
}

export function computeHabitStreaks(habit) {
  const today = new Date();
  const todayStr = todayISO();
  const yesterdayStr = iso(addDays(today, -1));

  // Compute current streak (allowing today to still be in progress if yesterday was completed)
  let current = 0;
  const todayDone = getHabitProgress(habit, todayStr).completed;
  let cursor = todayDone ? today : addDays(today, -1);

  if (todayDone || getHabitProgress(habit, yesterdayStr).completed) {
    for (let i = 0; i < 730; i++) {
      const dISO = iso(cursor);
      if (getHabitProgress(habit, dISO).completed) {
        current++;
        cursor = addDays(cursor, -1);
      } else {
        break;
      }
    }
  }

  // Compute longest streak and total completions across all logged dates
  const completedDates = Object.keys(habit.logs || {})
    .filter((d) => getHabitProgress(habit, d).completed)
    .sort();

  let best = 0;
  let run = 0;
  let prevDate = null;

  for (const dStr of completedDates) {
    const cur = new Date(`${dStr}T00:00:00`);
    if (prevDate) {
      const diffDays = Math.round((cur - prevDate) / 86400000);
      if (diffDays === 1) {
        run++;
      } else {
        run = 1;
      }
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prevDate = cur;
  }

  // 30-day completion rate
  let done30 = 0;
  for (let i = 0; i < 30; i++) {
    const dStr = iso(addDays(today, -i));
    if (getHabitProgress(habit, dStr).completed) done30++;
  }

  return {
    current,
    best: Math.max(best, current),
    total: completedDates.length,
    rate30: Math.round((done30 / 30) * 100),
  };
}

export function buildHeatmapColumns(weeksCount = 16) {
  const today = new Date();
  const totalDays = weeksCount * 7;
  // Align columns Sunday -> Saturday ending on the current week's Saturday
  const dayOfWeek = today.getDay(); // 0..6
  const weekEnd = addDays(today, 6 - dayOfWeek);
  const start = addDays(weekEnd, -(totalDays - 1));
  const todayStr = iso(today);

  const columns = [];
  for (let w = 0; w < weeksCount; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const dateObj = addDays(start, w * 7 + d);
      const dISO = iso(dateObj);
      col.push({
        iso: dISO,
        date: dateObj,
        isFuture: dISO > todayStr,
        isToday: dISO === todayStr,
      });
    }
    columns.push(col);
  }
  return columns;
}

export function getLastNDays(n = 7) {
  const today = new Date();
  const days = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    days.push({
      date: d,
      iso: iso(d),
      short: d.toLocaleDateString(undefined, { weekday: "narrow" }),
      dayLabel: d.toLocaleDateString(undefined, { weekday: "short" }),
      num: d.getDate(),
      isToday: i === 0,
    });
  }
  return days;
}

export function createStarterHabits() {
  const today = new Date();
  const logsFromOffsets = (entries) => {
    const out = {};
    for (const [offset, val] of entries) {
      out[iso(addDays(today, -offset))] = val;
    }
    return out;
  };

  return [
    {
      id: "habit-focus",
      name: "Deep Work",
      emoji: "💻",
      color: "blue",
      type: "timer",
      target: 45,
      unit: "min",
      schedule: "daily",
      logs: logsFromOffsets([
        [1, 45],
        [2, 50],
        [3, 45],
        [4, 30],
        [5, 45],
        [7, 45],
        [8, 60],
        [10, 45],
        [11, 45],
      ]),
      notes: {},
      createdAt: Date.now() - 86400000 * 14,
    },
    {
      id: "habit-read",
      name: "Read 20 pages",
      emoji: "📚",
      color: "emerald",
      type: "count",
      target: 20,
      unit: "pages",
      schedule: "daily",
      logs: logsFromOffsets([
        [0, 20],
        [1, 20],
        [2, 15],
        [3, 20],
        [4, 20],
        [6, 20],
        [7, 20],
        [9, 10],
        [12, 20],
      ]),
      notes: {},
      createdAt: Date.now() - 86400000 * 14,
    },
    {
      id: "habit-water",
      name: "Morning Workout",
      emoji: "🏃",
      color: "amber",
      type: "check",
      target: 1,
      unit: "",
      schedule: "daily",
      logs: logsFromOffsets([
        [1, 1],
        [2, 1],
        [3, 1],
        [5, 1],
        [6, 1],
        [8, 1],
        [9, 1],
      ]),
      notes: {},
      createdAt: Date.now() - 86400000 * 14,
    },
  ];
}
