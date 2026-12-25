import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useAccount } from "./AuthContext.jsx";
import { habitFromApi, habitToApi } from "../api/normalize.js";
import { TasklyWidget } from "../api/widgetPlugin.js";
import { addDays, iso, todayISO } from "../utils/date.js";
import { getHabitColor } from "../utils/habits.js";

const HabitContext = createContext(null);
export const useHabits = () => useContext(HabitContext);

const round2 = (n) => Math.round(n * 100) / 100;

// Must match HabitStore.applyOp() in the Android code.
function applyWidgetOp(op, value, type, target) {
  if (op.kind === "toggle") {
    return type === "check" ? (value >= 1 ? 0 : 1) : (value > 0 ? 0 : target);
  }
  if (op.kind === "step") return Math.min(type === "count" ? target : Infinity, Math.max(0, round2(value + Number(op.delta || 0))));
  return value;
}

export function HabitProvider({ children }) {
  const { services } = useAccount();
  const { services: { habitAPI }, user } = useAccount();
  const [habits, setHabits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // --- widget bridge state ---
  const habitsRef = useRef(habits);
  habitsRef.current = habits;
  const setLogRef = useRef(null);
  const opAckRef = useRef([]); // widget actions applied here but not yet acknowledged
  const [opTick, setOpTick] = useState(0);

  const refresh = useCallback(async () => {
    const rows = await habitAPI.getHabits();
    setHabits(rows.map(habitFromApi));
  }, []);

  useEffect(() => services.listen?.(refresh), [services, refresh]);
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

  // App -> widget: habits + logs (recent history only)
  useEffect(() => {
    if (user || !Capacitor.isNativePlatform() || loading || error) return;
    const cutoff = iso(addDays(new Date(), -800));
    const sent = [...opAckRef.current];
    TasklyWidget.setHabits({
      habits: habits.map((habit) => ({
        id: String(habit.id),
        name: habit.name,
        emoji: habit.emoji || "",
        color: getHabitColor(habit.color).hex,
        type: habit.type,
        target: habit.type === "check" ? 1 : Math.max(habit.type === "timer" ? 1 / 60 : 1, Number(habit.target) || 1),
        unit: habit.unit || "",
        logs: Object.fromEntries(
          Object.entries(habit.logs || {}).filter(([date, value]) => date >= cutoff && Number(value) > 0)
        ),
      })),
      ackOps: sent,
    })
      .then(() => {
        opAckRef.current = opAckRef.current.filter((id) => !sent.includes(id));
      })
      .catch((syncError) => console.warn("Could not refresh the habit widget", syncError));
  }, [habits, loading, opTick]);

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
      target: data.type === "check" ? 1 : Math.max(data.type === "timer" ? 1 / 60 : 1, Number(data.target) || 1),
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

  const setHabitLog = (id, dateISO = todayISO(), value = 0) => {
    const habit = habitsRef.current.find(item => item.id === id);
    if (!habit) return;
    const limit = habit.type === "count" ? habit.target : Infinity;
    const next = Math.min(limit, Math.max(0, Number(value) || 0));
    return report(() => habitAPI.setEntry(id, dateISO, next), (entry) => {
      if (next > (habit.logs?.[dateISO] || 0)) {
        window.dispatchEvent(new CustomEvent("habit-progress", { detail: habit.type }));
      }
      setHabits((all) => all.map((habit) => habit.id === id
        ? { ...habit, logs: { ...habit.logs, [dateISO]: Number(entry.value) || 0 } }
        : habit));
    });
  };
  setLogRef.current = setHabitLog;

  const toggleHabitDay = (id, dateISO = todayISO()) => {
    const habit = habits.find((item) => item.id === id);
    if (!habit) return;
    const target = habit.type === "check" ? 1 : Math.max(habit.type === "timer" ? 1 / 60 : 1, Number(habit.target) || 1);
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
    const next = habit.type === "timer" ? Math.round((current + delta) * 60) / 60 : Math.min(current, habit.target) + delta;
    return setHabitLog(id, dateISO, next);
  };

  const addTimerSeconds = (id, seconds, dateISO = todayISO()) => {
    const minutes = Math.max(0, seconds) / 60;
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

  // Widget -> app: save ticks / +1 / timer minutes done on the home screen
  useEffect(() => {
    if (user || !Capacitor.isNativePlatform() || loading || error) return;
    let busy = false;

    const applyWidgetOps = async () => {
      if (busy) return;
      busy = true;
      try {
        const { ops = [] } = await TasklyWidget.getHabitOps();
        const fresh = ops.filter((op) => !opAckRef.current.includes(op.id));
        if (!fresh.length) return;

        // One write per habit/day, computed from the latest saved value
        const groups = new Map();
        for (const op of fresh) {
          const key = `${op.habitId}|${op.date}`;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(op);
        }
        for (const group of groups.values()) {
          const habit = habitsRef.current.find((item) => String(item.id) === group[0].habitId);
          if (habit) {
            const target = habit.type === "check" ? 1 : Math.max(habit.type === "timer" ? 1 / 60 : 1, Number(habit.target) || 1);
            let value = Number(habit.logs?.[group[0].date]) || 0;
            for (const op of group) value = applyWidgetOp(op, value, habit.type, target);
            await setLogRef.current(habit.id, group[0].date, value);
          }
          group.forEach((op) => opAckRef.current.push(op.id));
        }
        setOpTick((n) => n + 1); // fresh snapshot + acknowledgement
      } catch (syncError) {
        console.warn("Could not apply the habit widget update", syncError);
      } finally {
        busy = false;
      }
    };

    applyWidgetOps();
    const onVisible = () => {
      if (document.visibilityState === "visible") applyWidgetOps();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(applyWidgetOps, 2000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [loading]);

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
