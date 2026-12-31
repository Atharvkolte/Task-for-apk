import { useEffect, useMemo, useRef, useState } from "react";
import { useHabits } from "../context/HabitContext.jsx";
import { useTasks } from "../context/TaskContext.jsx";
import useLocalStorage from "../hooks/useLocalStorage.js";
import {
  computeHabitStreaks,
  formatCellValue,
  formatLoggedMinutes,
  getHabitColor,
  getHabitProgress,
  getHeatLevel,
  getLastNDays,
  getProgressiveColor,
} from "../utils/habits.js";
import { todayISO } from "../utils/date.js";
import { CheckIcon, PlusIcon } from "../components/common/Icons.jsx";
import ConfirmDialog from "../components/common/ConfirmDialog.jsx";
import HabitGridCard from "../components/streak/HabitGridCard.jsx";
import HabitFormModal from "../components/streak/HabitFormModal.jsx";
import HabitDetailModal from "../components/streak/HabitDetailModal.jsx";
import { SharedTimer, useSharedTimers } from "../components/streak/SharedTimer.jsx";
import "./StreakPage.css";

const VIEW_TABS = [
  { id: "grid", label: "Grid" },
  { id: "week", label: "Week" },
  { id: "today", label: "Today" },
];

function formatTimerClock(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function StreakPage({ activeTimer, setActiveTimer }) {
  const {
    habits,
    addHabit,
    updateHabit,
    deleteHabit,
    setHabitLog,
    toggleHabitDay,
    stepHabitCount,
    addTimerSeconds,
  } = useHabits();
  const { tasks } = useTasks();
  const controls = useSharedTimers(habits.some(h => h.type === "timer"));
  function shared(habit, compact = false) {
    const row = controls.rows[habit.id];
    if (habit.type !== "timer" || activeTimer?.habitId === habit.id) return null;
    if (!row && controls.signedIn && !controls.error) return <small role="status" aria-label="Checking shared timer">{compact ? "…" : "Checking shared timer…"}</small>;
    if (!row || (controls.error && !navigator.onLine && !["running","paused"].includes(row.state))) return null;
    return <SharedTimer timer={row} controls={controls} compact={compact} />;
  }

  const [viewMode, setViewMode] = useLocalStorage("streak.view", "grid");
  const [formOpen, setFormOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState(null);
  const [detailHabitId, setDetailHabitId] = useState(null);
  const [habitToDelete, setHabitToDelete] = useState(null);
  const [feedbackMap, setFeedbackMap] = useState({}); // { [habitId]: string }
  const feedbackTimersRef = useRef({});


  useEffect(() => {
    return () => {
      Object.values(feedbackTimersRef.current).forEach(clearTimeout);
    };
  }, []);

  const showFeedback = (habitId, message) => {
    if (feedbackTimersRef.current[habitId]) {
      clearTimeout(feedbackTimersRef.current[habitId]);
    }
    setFeedbackMap((prev) => ({ ...prev, [habitId]: message }));
    feedbackTimersRef.current[habitId] = setTimeout(() => {
      setFeedbackMap((prev) => {
        const next = { ...prev };
        delete next[habitId];
        return next;
      });
    }, 4500);
  };

  const commitRunningTimer = (timerObj) => {
    if (!timerObj || timerObj.seconds <= 0) return 0;
    return addTimerSeconds(timerObj.habitId, timerObj.seconds, todayISO());
  };

  const handleToggleTimer = (habit) => {
    const todayStr = todayISO();
    if (activeTimer && activeTimer.habitId === habit.id) {
      const prevLogged = habit.logs?.[todayStr] || 0;
      const addedMins = commitRunningTimer(activeTimer);
      setActiveTimer(null);
      if (addedMins > 0) {
        const total = prevLogged + addedMins;
        showFeedback(
          habit.id,
          `Paused · +${formatLoggedMinutes(addedMins)} (Total today: ${formatLoggedMinutes(
            total
          )} / ${formatLoggedMinutes(habit.target)})`
        );
      }
      return;
    }

    if (activeTimer) {
      commitRunningTimer(activeTimer);
    }
    setActiveTimer({ habitId: habit.id, seconds: 0 });
    window.dispatchEvent(new CustomEvent("habit-progress", { detail: "timer" }));
  };

  const handleResetTimer = async (habit) => {
    const todayStr = todayISO();
    const timer = controls.rows[habit.id];
    if (timer && shared(habit) && ["running", "paused"].includes(timer.state)) {
      if (controls.error || !(await controls.change(timer, "reset"))) return;
    }
    if (activeTimer && activeTimer.habitId === habit.id) {
      setActiveTimer(null);
    }
    if (!(await setHabitLog(habit.id, todayStr, 0))) return;
    showFeedback(habit.id, "↺ Timer reset to 0m");
  };

  const handleTickHabit = (habit) => {
    const timer = controls.rows[habit.id];
    if (timer && shared(habit) && ["running","paused"].includes(timer.state)) {
      if (!controls.error) controls.change(timer, "finish");
      return;
    }
    const todayStr = todayISO();
    const prog = getHabitProgress(habit, todayStr);

    if (habit.type === "timer") {
      if (activeTimer && activeTimer.habitId === habit.id) {
        const prevLogged = prog.value;
        const addedMins = commitRunningTimer(activeTimer);
        setActiveTimer(null);
        const nextTotal = prevLogged + addedMins;
        if (addedMins > 0) {
          showFeedback(
            habit.id,
            `✓ Logged ${formatLoggedMinutes(addedMins)} · Today: ${formatLoggedMinutes(
              nextTotal
            )} / ${formatLoggedMinutes(prog.target)}`
          );
        } else {
          toggleHabitDay(habit.id, todayStr);
          const toggled = !prog.completed;
          showFeedback(
            habit.id,
            toggled
              ? `✓ Completed ${formatLoggedMinutes(prog.target)} today`
              : "Cleared today's log"
          );
        }
        return;
      }

      toggleHabitDay(habit.id, todayStr);
      if (prog.completed) {
        showFeedback(habit.id, "Cleared today's logged time");
      } else {
        showFeedback(
          habit.id,
          `✓ Done today: ${formatLoggedMinutes(prog.target)} / ${formatLoggedMinutes(
            prog.target
          )}`
        );
      }
      return;
    }

    if (habit.type === "count") {
      toggleHabitDay(habit.id, todayStr);
      if (prog.completed) {
        showFeedback(habit.id, "Cleared today's count");
      } else {
        showFeedback(
          habit.id,
          `✓ Done today: ${prog.target} / ${prog.target} ${habit.unit || "units"}`
        );
      }
      return;
    }

    toggleHabitDay(habit.id, todayStr);
    showFeedback(habit.id, prog.completed ? "Unmarked today" : "✓ Completed today");
  };

  const todayStr = todayISO();
  const last7Days = useMemo(() => getLastNDays(7), []);

  const summary = useMemo(() => {
    let completedToday = 0;
    let bestCurrentStreak = 0;
    let totalTicks = 0;
    let weekPossible = habits.length * 7;
    let weekDone = 0;

    for (const h of habits) {
      if (getHabitProgress(h, todayStr).completed) completedToday++;
      const s = computeHabitStreaks(h);
      if (s.current > bestCurrentStreak) bestCurrentStreak = s.current;
      totalTicks += s.total;

      for (const d of last7Days) {
        if (getHabitProgress(h, d.iso).completed) weekDone++;
      }
    }

    const todoDoneCount = tasks.filter((t) => t.completed).length;
    const todayPct = habits.length ? Math.round((completedToday / habits.length) * 100) : 0;
    const weekPct = weekPossible ? Math.round((weekDone / weekPossible) * 100) : 0;

    return {
      completedToday,
      totalHabits: habits.length,
      todayPct,
      bestCurrentStreak,
      totalTicks,
      weekPct,
      todoDoneCount,
    };
  }, [habits, tasks, todayStr, last7Days]);

  const todayDisplay = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  return (
    <div className="streak-page">
      <div className="streak-container">
        {/* Header Bar */}
        <header className="streak-header">
          <div>
            <h1 className="streak-title">Habit Streaks</h1>
            <p className="streak-subtitle">
              {todayDisplay} · {summary.completedToday} of {summary.totalHabits} completed today
            </p>
          </div>

          <div className="streak-header-actions">
            <div className="streak-view-switcher" role="tablist" aria-label="Streak view">
              {VIEW_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={viewMode === tab.id}
                  className={`streak-view-btn ${viewMode === tab.id ? "active" : ""}`}
                  onClick={() => setViewMode(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="streak-new-btn"
              onClick={() => {
                setEditingHabit(null);
                setFormOpen(true);
              }}
            >
              <PlusIcon /> New habit
            </button>
          </div>
        </header>

        {/* Bento Summary Analytics Row */}
        {controls.error && <div role="status">{controls.error} <button onClick={controls.refresh}>Refresh</button></div>}
        <section className="streak-bento-stats" aria-label="Streak summary">
          <div className="bento-stat-card">
            <span className="bento-stat-label">Active Best Streak</span>
            <div className="bento-stat-value">
              <span>🔥 {summary.bestCurrentStreak}</span>
              <span className="bento-stat-unit">days</span>
            </div>
          </div>

          <div className="bento-stat-card">
            <div className="bento-stat-top">
              <span className="bento-stat-label">Today&apos;s Progress</span>
              <span className="bento-stat-pct">{summary.todayPct}%</span>
            </div>
            <div className="bento-stat-value">
              <span>
                {summary.completedToday}/{summary.totalHabits}
              </span>
              <span className="bento-stat-unit">habits</span>
            </div>
            <div className="bento-progress-track">
              <div
                className="bento-progress-fill"
                style={{ width: `${summary.todayPct}%` }}
              />
            </div>
          </div>

          <div className="bento-stat-card">
            <span className="bento-stat-label">7-Day Consistency</span>
            <div className="bento-stat-value">
              <span>{summary.weekPct}%</span>
              <span className="bento-stat-unit">this week</span>
            </div>
          </div>

          <div className="bento-stat-card">
            <span className="bento-stat-label">Total Check-ins</span>
            <div className="bento-stat-value">
              <span>{summary.totalTicks}</span>
              <span className="bento-stat-unit">
                ticks · {summary.todoDoneCount} tasks done
              </span>
            </div>
          </div>
        </section>

        {/* Empty State */}
        {habits.length === 0 ? (
          <div className="streak-empty">
            <div className="streak-empty-icon">🔥</div>
            <h2>Build your daily streak</h2>
            <p>
              Track daily yes/no habits, numeric goals, or timed focus sessions with visual
              contribution grids.
            </p>
            <button
              type="button"
              className="primary-btn"
              onClick={() => {
                setEditingHabit(null);
                setFormOpen(true);
              }}
            >
              Create your first habit
            </button>
          </div>
        ) : viewMode === "grid" ? (
          /* Habit Ticks Contribution Grid Bento View */
          <section className="streak-grid-list">
            {habits.map((habit) => (
              <HabitGridCard
                key={habit.id}
                habit={habit}
                activeTimer={activeTimer}
                sharedTimer={shared(habit, true)}
                sharedActive={["running", "paused"].includes(controls.rows[habit.id]?.state)}
                sharedDisabled={controls.busy || !!controls.error}
                tickFeedback={feedbackMap[habit.id]}
                onToggleTimer={handleToggleTimer}
                onResetTimer={handleResetTimer}
                onTickHabit={handleTickHabit}
                onOpenDetail={(id) => setDetailHabitId(id)}
                onEdit={(h) => {
                  setEditingHabit(h);
                  setFormOpen(true);
                }}
                onRequestDelete={(h) => setHabitToDelete(h)}
              />
            ))}
          </section>
        ) : viewMode === "week" ? (
          /* 7-Day Rolling Week Matrix View */
          <section className="streak-week-card">
            <div className="streak-week-header">
              <div className="streak-week-col-habit">Habit</div>
              {last7Days.map((d) => (
                <div
                  key={d.iso}
                  className={`streak-week-col-day ${d.isToday ? "today" : ""}`}
                >
                  <span className="week-day-name">{d.dayLabel}</span>
                  <span className="week-day-num">{d.num}</span>
                </div>
              ))}
              <div className="streak-week-col-score">Week</div>
            </div>

            <div className="streak-week-rows">
              {habits.map((habit) => {
                const color = getHabitColor(habit.color);
                const streaks = computeHabitStreaks(habit);
                const weekDoneCount = last7Days.filter(
                  (d) => getHabitProgress(habit, d.iso).completed
                ).length;

                return (
                  <div
                    key={habit.id}
                    className="streak-week-row"
                    style={{ "--habit-color": color.hex, "--habit-soft": color.soft }}
                  >
                    <button
                      type="button"
                      className="streak-week-habit-btn"
                      onClick={() => setDetailHabitId(habit.id)}
                    >
                      <span className="habit-emoji small">{habit.emoji}</span>
                      <div className="streak-week-habit-meta">
                        <span className="streak-week-habit-name">{habit.name}</span>
                        <span className="streak-week-habit-streak">🔥 {streaks.current}d</span>
                      </div>
                    </button>

                    {last7Days.map((d) => {
                      const prog = getHabitProgress(habit, d.iso);
                      const level = getHeatLevel(prog.ratio);
                      const tone = getProgressiveColor(prog.ratio);
                      const cellNum = formatCellValue(habit, prog.value);

                      return (
                        <div key={d.iso} className="streak-week-cell">
                          <button
                            type="button"
                            className={`week-tick-box lvl-${level} ${
                              prog.completed ? "done" : ""
                            } ${d.isToday ? "today" : ""}`}
                            style={
                              prog.value > 0
                                ? {
                                    "--cell-color": tone.hex,
                                    "--cell-soft": tone.soft,
                                  }
                                : undefined
                            }
                            onClick={() => toggleHabitDay(habit.id, d.iso)}
                            title={
                              habit.type === "timer"
                                ? `${habit.name} · ${formatLoggedMinutes(prog.value)} / ${formatLoggedMinutes(
                                    prog.target
                                  )}`
                                : habit.type === "count"
                                ? `${habit.name} · ${prog.value} / ${prog.target} ${habit.unit}`
                                : `${habit.name} · ${d.dayLabel} ${d.num}`
                            }
                            aria-label={`Toggle ${habit.name} on ${d.iso}`}
                          >
                            {habit.type === "check" ? (
                              prog.completed && <CheckIcon size={13} />
                            ) : (
                              cellNum && <span className="week-cell-num">{cellNum}</span>
                            )}
                          </button>
                        </div>
                      );
                    })}

                    <div className="streak-week-score">
                      <span>{weekDoneCount}/7</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          /* Today Focus View (1-Tap Check-In, Live Progressive Color & Timer) */
          <section className="streak-today-list">
            {habits.map((habit) => {
              const prog = getHabitProgress(habit, todayStr);
              const streaks = computeHabitStreaks(habit);
              const isRunning = activeTimer?.habitId === habit.id;
              const liveTotalMins =
                prog.value + (isRunning ? activeTimer.seconds / 60 : 0);
              const liveRatio =
                habit.type === "timer"
                  ? Math.min(1, liveTotalMins / prog.target)
                  : prog.ratio;
              const livePct = Math.round(liveRatio * 100);
              const tone = getProgressiveColor(liveRatio);

              return (
                <div
                  key={habit.id}
                  className={`streak-today-row ${prog.completed ? "completed" : ""} ${
                    isRunning ? "timer-active" : ""
                  }`}
                  style={{
                    "--habit-color": tone.hex,
                    "--habit-soft": tone.soft,
                    "--prog-color": tone.hex,
                    "--prog-soft": tone.soft,
                    "--prog-glow": tone.glow,
                  }}
                >
                  <div className="today-row-main">
                    <button
                      type="button"
                      className={`today-big-check ${prog.completed ? "checked" : ""}`}
                      onClick={() => handleTickHabit(habit)}
                      aria-label={prog.completed ? "Mark incomplete" : "Complete today"}
                    >
                      {prog.completed && <CheckIcon size={16} />}
                    </button>

                    <button
                      type="button"
                      className="today-habit-info"
                      onClick={() => setDetailHabitId(habit.id)}
                    >
                      <span className="habit-emoji">{habit.emoji}</span>
                      <div className="today-habit-text">
                        <span className="today-habit-name">{habit.name}</span>
                        <span className="today-habit-meta">
                          🔥 {streaks.current}d streak ·{" "}
                          {habit.type === "check"
                            ? prog.completed
                              ? "Done today"
                              : "Tap to tick"
                            : habit.type === "timer"
                            ? `Done: ${formatLoggedMinutes(liveTotalMins)} / ${formatLoggedMinutes(
                                prog.target
                              )} (${livePct}%)`
                            : `Done: ${prog.value} / ${prog.target} ${
                                habit.unit || "units"
                              } (${livePct}%)`}
                        </span>
                      </div>
                    </button>

                    <div className="today-habit-controls">
                      {habit.type === "count" && (
                        <div className="habit-stepper">
                          <button
                            type="button"
                            className="habit-step-btn"
                            onClick={() => stepHabitCount(habit.id, -1, todayStr)}
                            disabled={prog.value <= 0}
                          >
                            −
                          </button>
                          <button
                            type="button"
                            className={`habit-step-btn plus ${prog.completed ? "checked" : ""}`}
                            disabled={prog.completed}
                onClick={() => stepHabitCount(habit.id, 1, todayStr)}
                          >
                            <PlusIcon />
                          </button>
                        </div>
                      )}

                      {habit.type === "timer" && !shared(habit) && (
                        <div className="habit-timer-controls">
                          <button
                            type="button"
                            className={`habit-timer-btn ${isRunning ? "running" : ""}`}
                            onClick={() => handleToggleTimer(habit)}
                          >
                            {isRunning
                              ? `⏸ ${formatTimerClock(activeTimer.seconds)}`
                              : "▶ Start timer"}
                          </button>
                          {(isRunning || prog.value > 0) && (
                            <button
                              type="button"
                              className="habit-reset-btn"
                              onClick={() => handleResetTimer(habit)}
                              title="Reset timer & today's logged minutes"
                              aria-label="Reset timer"
                            >
                              ↺
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {shared(habit)}
                  {habit.type !== "check" && (
                    <div className="habit-progress-track today-track" aria-hidden="true">
                      <div
                        className="habit-progress-fill"
                        style={{ width: `${livePct}%` }}
                      />
                    </div>
                  )}

                  {feedbackMap[habit.id] && (
                    <div className="habit-tick-feedback" role="status">
                      {feedbackMap[habit.id]}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}
      </div>

      <HabitFormModal
        open={formOpen}
        initialHabit={editingHabit}
        onClose={() => {
          setFormOpen(false);
          setEditingHabit(null);
        }}
        onSave={(data) => {
          if (editingHabit) updateHabit(editingHabit.id, data);
          else addHabit(data);
        }}
      />

      <HabitDetailModal
        habitId={detailHabitId}
        onClose={() => setDetailHabitId(null)}
        onEdit={(h) => {
          setEditingHabit(h);
          setFormOpen(true);
        }}
        onRequestDelete={(h) => setHabitToDelete(h)}
      />

      <ConfirmDialog
        open={Boolean(habitToDelete)}
        title="Delete habit?"
        message={
          habitToDelete
            ? `Are you sure you want to delete "${habitToDelete.name}" and its streak history?`
            : ""
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onCancel={() => setHabitToDelete(null)}
        onConfirm={() => {
          if (habitToDelete) {
            if (activeTimer?.habitId === habitToDelete.id) setActiveTimer(null);
            deleteHabit(habitToDelete.id);
          }
          setHabitToDelete(null);
        }}
      />
    </div>
  );
}
