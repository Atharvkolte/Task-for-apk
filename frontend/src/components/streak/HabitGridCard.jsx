import { useMemo } from "react";
import { useHabits } from "../../context/HabitContext.jsx";
import {
  buildHeatmapColumns,
  computeHabitStreaks,
  formatCellValue,
  formatLoggedMinutes,
  getHabitColor,
  getHabitProgress,
  getHeatLevel,
  getProgressiveColor,
} from "../../utils/habits.js";
import { formatDate, todayISO } from "../../utils/date.js";
import { CheckIcon, PlusIcon, TrashIcon } from "../common/Icons.jsx";
import "./HabitGridCard.css";

function formatClock(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function HabitGridCard({
  habit,
  activeTimer,
  sharedTimer,
  sharedActive,
  sharedDisabled,
  tickFeedback,
  onToggleTimer,
  onResetTimer,
  onTickHabit,
  onOpenDetail,
  onEdit,
  onRequestDelete,
}) {
  const { toggleHabitDay, stepHabitCount } = useHabits();
  const todayStr = todayISO();

  const color = getHabitColor(habit.color);
  const streaks = useMemo(() => computeHabitStreaks(habit), [habit]);
  const todayProg = getHabitProgress(habit, todayStr);
  const columns = useMemo(() => buildHeatmapColumns(14), []);

  const isTimerRunning = activeTimer?.habitId === habit.id;
  const liveSeconds = isTimerRunning ? activeTimer.seconds : 0;
  const liveTotalMinutes = todayProg.value + liveSeconds / 60;
  const liveRatio =
    habit.type === "timer"
      ? Math.min(1, liveTotalMinutes / todayProg.target)
      : todayProg.ratio;
  const livePct = Math.round(liveRatio * 100);
  const progTone = getProgressiveColor(liveRatio);

  const countRemaining = Math.max(0, todayProg.target - todayProg.value);
  const timerRemainingMins = Math.max(0, todayProg.target - liveTotalMinutes);

  return (
    <article
      className={`habit-card ${todayProg.completed ? "done-today" : ""} ${
        isTimerRunning ? "timer-active" : ""
      }`}
      style={{
        "--habit-color": color.hex,
        "--habit-soft": color.soft,
        "--prog-color": progTone.hex,
        "--prog-soft": progTone.soft,
        "--prog-glow": progTone.glow,
      }}
    >
      {/* Card Header */}
      <div className="habit-card-head">
        <button
          type="button"
          className="habit-identity"
          onClick={() => onOpenDetail(habit.id)}
          title="View full year grid, stats & journal"
        >
          <span className="habit-emoji" aria-hidden="true">
            {habit.emoji}
          </span>
          <div className="habit-title-group">
            <h3 className="habit-name">{habit.name}</h3>
            <span className="habit-sub">
              {habit.type === "check" &&
                (todayProg.completed ? "Completed today" : "Daily check-in")}
              {habit.type === "count" &&
                `${todayProg.value} / ${todayProg.target} ${habit.unit || "done"}`}
              {habit.type === "timer" &&
                `${formatLoggedMinutes(liveTotalMinutes)} / ${formatLoggedMinutes(
                  todayProg.target
                )}`}
            </span>
          </div>
        </button>

        <div className="habit-head-right">
          <div className="habit-streak-pill" title={`Best streak: ${streaks.best} days`}>
            <span className="habit-fire" aria-hidden="true">
              🔥
            </span>
            <span>{streaks.current}d</span>
          </div>

          {/* 1-tap Check / Stepper / Stopwatch */}
          {sharedTimer && (
            <div className="habit-timer-controls">
              {sharedTimer}
              {(sharedActive || todayProg.value > 0) && (
                <button type="button" className="habit-reset-btn"
                  disabled={sharedDisabled}
                  onClick={() => onResetTimer(habit)}
                  title="Reset timer & today's logged minutes"
                  aria-label="Reset timer">
                  ↺
                </button>
              )}
              <button type="button"
                className={`habit-tick-btn small ${todayProg.completed ? "checked" : ""}`}
                disabled={sharedActive && sharedDisabled}
                onClick={() => onTickHabit(habit)}
                title={sharedActive ? "Finish & log timer session" : "Complete / show logged time"}
                aria-label={sharedActive ? "Finish and save timer" : "Toggle timer goal"}>
                <CheckIcon size={13} />
              </button>
            </div>
          )}
          {habit.type === "check" && (
            <button
              type="button"
              className={`habit-tick-btn ${todayProg.completed ? "checked" : ""}`}
              onClick={() => onTickHabit(habit)}
              aria-label={todayProg.completed ? "Unmark today" : "Complete today"}
              title={todayProg.completed ? "Completed today" : "Tick off today"}
            >
              <CheckIcon size={15} />
            </button>
          )}

          {habit.type === "count" && (
            <div className="habit-stepper">
              <button
                type="button"
                className="habit-step-btn"
                onClick={() => stepHabitCount(habit.id, -1, todayStr)}
                aria-label="Decrease count"
                disabled={todayProg.value <= 0}
              >
                −
              </button>
              <button
                type="button"
                className={`habit-step-btn plus ${todayProg.completed ? "checked" : ""}`}
                disabled={todayProg.completed}
                onClick={() => stepHabitCount(habit.id, 1, todayStr)}
                aria-label="Increase count"
              >
                <PlusIcon />
              </button>
              <button
                type="button"
                className={`habit-tick-btn small ${todayProg.completed ? "checked" : ""}`}
                onClick={() => onTickHabit(habit)}
                title="Mark goal complete or show logged work"
                aria-label="Toggle count complete"
              >
                <CheckIcon size={13} />
              </button>
            </div>
          )}

          {habit.type === "timer" && !sharedTimer && (
            <div className="habit-timer-controls">
              <button
                type="button"
                className={`habit-timer-btn ${isTimerRunning ? "running" : ""}`}
                onClick={() => onToggleTimer(habit)}
                title={isTimerRunning ? "Pause & save elapsed time" : "Start stopwatch"}
              >
                {isTimerRunning ? `⏸ ${formatClock(activeTimer.seconds)}` : "▶ Start"}
              </button>
              {(isTimerRunning || todayProg.value > 0) && (
                <button
                  type="button"
                  className="habit-reset-btn"
                  onClick={() => onResetTimer(habit)}
                  title="Reset timer & today's logged minutes"
                  aria-label="Reset timer"
                >
                  ↺
                </button>
              )}
              <button
                type="button"
                className={`habit-tick-btn small ${todayProg.completed ? "checked" : ""}`}
                onClick={() => onTickHabit(habit)}
                title={
                  isTimerRunning
                    ? "Finish & log timer session"
                    : "Complete / show logged time"
                }
                aria-label="Log timer or mark complete"
              >
                <CheckIcon size={13} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Live Progress Summary + Dynamic Color Bar for Count & Timer */}
      {habit.type !== "check" && (
        <div className="habit-progress-block">
          <div className="habit-progress-meta">
            <span className="habit-done-readout">
              {habit.type === "count" ? (
                <>
                  Done: <strong>{todayProg.value}</strong> / {todayProg.target}{" "}
                  {habit.unit || "units"}
                </>
              ) : (
                <>
                  Done: <strong>{formatLoggedMinutes(liveTotalMinutes)}</strong> /{" "}
                  {formatLoggedMinutes(todayProg.target)}
                </>
              )}
            </span>

            <span className="habit-pct-badge">
              {liveRatio >= 1
                ? "Goal reached ✓"
                : habit.type === "count"
                ? `${livePct}% · ${countRemaining} left`
                : `${livePct}% · ${formatLoggedMinutes(timerRemainingMins)} left`}
            </span>
          </div>

          <div className="habit-progress-track" aria-hidden="true">
            <div
              className="habit-progress-fill"
              style={{ width: `${livePct}%` }}
            />
          </div>
        </div>
      )}

      {/* Instant feedback pill after clicking Tick */}
      {tickFeedback && (
        <div className="habit-tick-feedback" role="status">
          {tickFeedback}
        </div>
      )}

      {/* Signature Habit Ticks Contribution Heatmap Grid */}
      <div className="habit-heatmap" role="grid" aria-label={`${habit.name} consistency grid`}>
        {columns.map((col, cIdx) => (
          <div key={cIdx} className="habit-heatmap-col">
            {col.map((cell) => {
              if (cell.isFuture) {
                return <span key={cell.iso} className="habit-tile future" />;
              }
              const prog = getHabitProgress(habit, cell.iso);
              const level = getHeatLevel(prog.ratio);
              const cellText = formatCellValue(habit, prog.value);
              const label =
                habit.type === "check"
                  ? prog.completed
                    ? "Completed"
                    : "Missed"
                  : habit.type === "timer"
                  ? `${formatLoggedMinutes(prog.value)} / ${formatLoggedMinutes(prog.target)}`
                  : `${prog.value} / ${prog.target}${habit.unit ? ` ${habit.unit}` : ""}`;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  className={`habit-tile lvl-${level} ${cell.isToday ? "is-today" : ""}`}
                  title={`${formatDate(cell.iso)} · ${label} (click to toggle)`}
                  aria-label={`${formatDate(cell.iso)}: ${label}`}
                  onClick={() => toggleHabitDay(habit.id, cell.iso)}
                >
                  {cellText && <span className="habit-tile-num">{cellText}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Card Footer */}
      <div className="habit-card-foot">
        <div className="habit-foot-stats">
          <span>Best: {streaks.best}d</span>
          <span>·</span>
          <span>30d: {streaks.rate30}%</span>
          <span>·</span>
          <span>{streaks.total} total</span>
        </div>

        <div className="habit-card-actions">
          <button
            type="button"
            className="habit-foot-btn"
            onClick={() => onEdit(habit)}
          >
            Edit
          </button>
          <button
            type="button"
            className="habit-foot-btn danger"
            onClick={() => onRequestDelete(habit)}
            aria-label={`Delete ${habit.name}`}
          >
            <TrashIcon />
          </button>
        </div>
      </div>
    </article>
  );
}
