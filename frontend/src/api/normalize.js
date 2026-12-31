const toLocalDateTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const normalizeTimeHHMM = (value) => {
  if (!value || typeof value !== "string") return "";
  const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (!match) return "";
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

const deriveStartTimeFromReminder = (reminderLocal) => {
  const match = typeof reminderLocal === "string" && reminderLocal.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : "";
};

const computeEndTimeHHMM = (startTime, durationMinutes) => {
  const start = normalizeTimeHHMM(startTime);
  const mins = Number(durationMinutes);
  if (!start || !Number.isFinite(mins) || mins <= 0) return "";
  const [h, m] = start.split(":").map(Number);
  const total = (h * 60 + m + Math.round(mins)) % (24 * 60);
  const endH = Math.floor(total / 60);
  const endM = total % 60;
  return `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
};

export function taskFromApi(task) {
  const reminder = toLocalDateTime(task.reminder_at);
  const duration = task.duration_minutes ?? 60;
  const startTime =
    normalizeTimeHHMM(task.start_time ?? task.startTime) ||
    deriveStartTimeFromReminder(reminder);
  const endTime =
    normalizeTimeHHMM(task.end_time ?? task.endTime) ||
    computeEndTimeHHMM(startTime, duration);

  return {
    id: task.id,
    listId: task.list_id,
    notePageId: task.note_page_id ?? null,
    title: task.title,
    description: task.description || "",
    completed: task.completed,
    starred: task.starred,
    priority: task.priority ?? 0,
    position: task.position ?? 0,
    dueDate: task.due_date || "",
    startTime,
    endTime,
    reminder,
    reminderInstant: task.reminder_at,
    duration,
    reminded: task.reminded,
    repeat: task.repeat || "none",
    subtasks: (task.subtasks || []).map((subtask) => ({
      id: subtask.id,
      title: subtask.title,
      done: subtask.done,
      position: subtask.position,
    })),
    createdAt: task.created_at ? new Date(task.created_at).getTime() : Date.now(),
    updatedAt: task.updated_at,
  };
}

const toReminderTimestamp = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

const TASK_FIELDS = {
  listId: "list_id",
  notePageId: "note_page_id",
  title: "title",
  description: "description",
  completed: "completed",
  starred: "starred",
  dueDate: "due_date",
  startTime: "start_time",
  endTime: "end_time",
  reminder: "reminder_at",
  duration: "duration_minutes",
  reminded: "reminded",
  repeat: "repeat",
};

export function taskToApi(task) {
  const payload = {};
  for (const [key, value] of Object.entries(task)) {
    if (key === "reminderInstant") continue;
    const apiKey = TASK_FIELDS[key] || key;
    if (key === "reminder") payload[apiKey] = toReminderTimestamp(value);
    else if (key === "dueDate") payload[apiKey] = value || null;
    else if (key === "startTime" || key === "endTime") payload[apiKey] = normalizeTimeHHMM(value) || null;
    else payload[apiKey] = value;
  }
  return payload;
}

export function habitFromApi(habit) {
  const logs = {};
  const notes = {};
  for (const entry of habit.entries || []) {
    logs[entry.entry_date] = Number(entry.value) || 0;
    if (entry.note) notes[entry.entry_date] = entry.note;
  }
  return {
    id: habit.id,
    name: habit.name,
    emoji: habit.emoji,
    color: habit.color,
    type: habit.type,
    target: habit.target,
    unit: habit.unit || "",
    schedule: habit.schedule || "daily",
    logs,
    notes,
    createdAt: habit.created_at ? new Date(habit.created_at).getTime() : Date.now(),
  };
}

const HABIT_FIELDS = {
  name: "name",
  emoji: "emoji",
  color: "color",
  type: "type",
  target: "target",
  unit: "unit",
  schedule: "schedule",
};

export function habitToApi(habit) {
  return Object.fromEntries(
    Object.entries(habit).map(([key, value]) => [HABIT_FIELDS[key] || key, value])
  );
}
