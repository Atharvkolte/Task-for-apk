const toLocalDateTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export function taskFromApi(task) {
  return {
    id: task.id,
    listId: task.list_id,
    title: task.title,
    description: task.description || "",
    completed: task.completed,
    starred: task.starred,
    dueDate: task.due_date || "",
    reminder: toLocalDateTime(task.reminder_at),
    duration: task.duration_minutes ?? 60,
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
  title: "title",
  description: "description",
  completed: "completed",
  starred: "starred",
  dueDate: "due_date",
  reminder: "reminder_at",
  duration: "duration_minutes",
  reminded: "reminded",
  repeat: "repeat",
};

export function taskToApi(task) {
  const payload = {};
  for (const [key, value] of Object.entries(task)) {
    const apiKey = TASK_FIELDS[key] || key;
    if (key === "reminder") payload[apiKey] = toReminderTimestamp(value);
    else if (key === "dueDate") payload[apiKey] = value || null;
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
