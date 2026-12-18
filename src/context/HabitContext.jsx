import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { habitAPI } from "../api/api.js";
import { habitFromApi, habitToApi } from "../api/normalize.js";
import { todayISO } from "../utils/date.js";

const HabitContext = createContext(null);
export const useHabits = () => useContext(HabitContext);

export function HabitProvider({ children }) {
  const [habits, setHabits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    
    const rows = await habitAPI.getHabits();
    setHabits(rows.map(habitFromApi));
  }, []);

  useEffect(() => {
    let active = true;
    setHabits([]);
    setLoading(true);
    setError("");
    (async () => {
      try {
        const rows = await habitAPI.getHabits();
        if (active) setHabits(rows.map(habitFromApi));
      } catch (loadError) {
        if (active) setError(loadError.message || "Could not load your habits");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const report = async (operation, onSuccess) => {
    try {
      setError("");
      const result = await operation();
      onSuccess?.(result);
      return result;
    } catch (operationError) {
      setError(operationError.message || "The change could not be saved");
      console.error("Habit API request failed", operationError);
      return null;
    }
  };

  const addHabit = (data) => {
    const payload = habitToApi({
      name: data.name.trim(),
      emoji: data.emoji || "🔥",
      color: data.color || "blue",
      type: data.type || "check",
      target: data.type === "check" ? 1 : Math.max(1, Number(data.target) || 1),
      unit: data.unit || (data.type === "timer" ? "min" : "") || null,
      schedule: data.schedule || "daily",
    });
    return report(() => habitAPI.createHabit(payload), (row) =>
      setHabits((all) => [...all, habitFromApi(row)])
    );
  };

  const updateHabit = (id, changes) =>
    report(() => habitAPI.updateHabit(id, habitToApi(changes)), (row) => {
      const updated = habitFromApi(row);
      setHabits((all) => all.map((habit) => habit.id === id ? updated : habit));
    });

  const deleteHabit = (id) =>
    report(() => habitAPI.deleteHabit(id), () => setHabits((all) => all.filter((habit) => habit.id !== id)));

  const setHabitLog = (id, dateISO = todayISO(), value = 0) =>
    report(() => habitAPI.setEntry(id, dateISO, Math.max(0, Number(value) || 0)), (entry) => {
      setHabits((all) => all.map((habit) => habit.id === id
        ? { ...habit, logs: { ...habit.logs, [dateISO]: Number(entry.value) || 0 } }
        : habit));
    });

  const toggleHabitDay = (id, dateISO = todayISO()) => {
    const habit = habits.find((item) => item.id === id);
    if (!habit) return;
    const target = habit.type === "check" ? 1 : Math.max(1, Number(habit.target) || 1);
    const current = Number(habit.logs?.[dateISO]) || 0;
    const value = habit.type === "check"
      ? (current >= 1 ? 0 : 1)
      : (current > 0 ? 0 : target);
    return setHabitLog(id, dateISO, value);
  };

  const stepHabitCount = (id, delta, dateISO = todayISO()) => {
    const habit = habits.find((item) => item.id === id);
    if (!habit) return;
    const current = Number(habit.logs?.[dateISO]) || 0;
    const next = Math.max(0, Number((current + delta).toFixed(2)));
    return setHabitLog(id, dateISO, next);
  };

  const addTimerSeconds = (id, seconds, dateISO = todayISO()) => {
    const minutes = Number((Math.max(0, seconds) / 60).toFixed(2));
    if (minutes <= 0) return 0;
    stepHabitCount(id, minutes, dateISO);
    return minutes;
  };

  const setHabitNote = (id, dateISO, text) =>
    report(() => habitAPI.setNote(id, dateISO, text.trim() ? text : null), (entry) => {
      setHabits((all) => all.map((habit) => {
        if (habit.id !== id) return habit;
        const notes = { ...habit.notes };
        if (entry.note) notes[dateISO] = entry.note;
        else delete notes[dateISO];
        return { ...habit, notes };
      }));
    });

  return (
    <HabitContext.Provider value={{
      habits, loading, error, refresh,
      addHabit, updateHabit, deleteHabit, setHabitLog,
      toggleHabitDay, stepHabitCount, addTimerSeconds, setHabitNote,
    }}>
      {children}
    </HabitContext.Provider>
  );
}
