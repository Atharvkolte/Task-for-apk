import SourceNote from "../notes/SourceNote.jsx";
import { useEffect, useMemo, useState } from "react";
import { useHabits } from "../../context/HabitContext.jsx";
import {
  buildHeatmapColumns,
  computeHabitStreaks,
  formatCellValue,
  getHabitColor,
  getHabitProgress,
  getHeatLevel,
} from "../../utils/habits.js";
import { formatDate, todayISO } from "../../utils/date.js";
import { CloseIcon, TrashIcon } from "../common/Icons.jsx";
import "./HabitModals.css";

export default function HabitDetailModal({ habitId, onClose, onEdit, onRequestDelete }) {
  const { habits, toggleHabitDay, setHabitNote, setHabitLog } = useHabits();
  const habit = habits.find((h) => h.id === habitId);

  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [noteDraft, setNoteDraft] = useState("");

  useEffect(() => {
    if (!habit) return;
    setNoteDraft(habit.notes?.[selectedDate] || "");
  }, [habit, selectedDate]);

  useEffect(() => {
    if (!habit) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [habit, onClose]);

  const columns = useMemo(() => buildHeatmapColumns(20), []);
  const streaks = useMemo(() => (habit ? computeHabitStreaks(habit) : null), [habit]);

  if (!habit) return null;

  const color = getHabitColor(habit.color);
  const selectedProg = getHabitProgress(habit, selectedDate);

  return (
    <div
      className="habit-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${habit.name} analytics`}
    >
      <div
        className="habit-modal-card detail-card"
        style={{ "--habit-color": color.hex, "--habit-soft": color.soft }}
      >
        <div className="habit-modal-head">
          <div className="habit-detail-title">
            <span className="habit-emoji">{habit.emoji}</span>
            <div>
              <h2>{habit.name}</h2>
              <span className="habit-sub">
                {habit.type === "check"
                  ? "Daily habit"
                  : `Target: ${habit.target} ${habit.unit || ""}`}
              </span>
            </div>
          </div>

          <div className="habit-detail-top-actions">
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                onClose();
                onEdit(habit);
              }}
            >
              Edit
            </button>
            <button
              type="button"
              className="icon-btn danger-hover"
              aria-label="Delete habit"
              onClick={() => {
                onClose();
                onRequestDelete(habit);
              }}
            >
              <TrashIcon />
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
        </div>

        {/* Analytics Stats Row */}
        <div className="habit-detail-stats">
          <div className="habit-stat-box">
            <span className="stat-val">🔥 {streaks.current}d</span>
            <span className="stat-lbl">Current streak</span>
          </div>
          <div className="habit-stat-box">
            <span className="stat-val">{streaks.best}d</span>
            <span className="stat-lbl">Best streak</span>
          </div>
          <div className="habit-stat-box">
            <span className="stat-val">{streaks.rate30}%</span>
            <span className="stat-lbl">Last 30 days</span>
          </div>
          <div className="habit-stat-box">
            <span className="stat-val">{streaks.total}</span>
            <span className="stat-lbl">Total ticks</span>
          </div>
        </div>

        {/* Extended Heatmap */}
        <div className="habit-detail-grid-wrap">
          <div className="habit-heatmap detail-heatmap">
            {columns.map((col, cIdx) => (
              <div key={cIdx} className="habit-heatmap-col">
                {col.map((cell) => {
                  if (cell.isFuture) {
                    return <span key={cell.iso} className="habit-tile future" />;
                  }
                  const prog = getHabitProgress(habit, cell.iso);
                  const level = getHeatLevel(prog.ratio);
                  const cellNum = formatCellValue(habit, prog.value);
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      className={`habit-tile lvl-${level} ${cell.isToday ? "is-today" : ""} ${
                        selectedDate === cell.iso ? "is-selected" : ""
                      }`}
                      title={formatDate(cell.iso)}
                      onClick={() => setSelectedDate(cell.iso)}
                    >
                      {cellNum && <span className="habit-tile-num">{cellNum}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Selected Day Backfill & Journal Reflection */}
        <div className="habit-journal-box">
          <div className="habit-journal-head">
            <span>
              {selectedDate === todayISO() ? "Today" : formatDate(selectedDate)} ·{" "}
              {selectedProg.completed ? "Completed" : `${selectedProg.value}/${selectedProg.target}`}
            </span>

            {habit.type === "check" ? (
              <button
                type="button"
                className="quick-chip active"
                onClick={() => toggleHabitDay(habit.id, selectedDate)}
              >
                {selectedProg.completed ? "Unmark day" : "Mark completed"}
              </button>
            ) : (
              <div className="habit-journal-val-edit">
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={selectedProg.value}
                  onChange={(e) =>
                    setHabitLog(habit.id, selectedDate, Math.max(0, Number(e.target.value)))
                  }
                  aria-label="Logged value"
                />
                <span>
                  / {selectedProg.target} {habit.unit}
                </span>
              </div>
            )}
          </div>

          <SourceNote source={"habit/" + habit.id + "/" + selectedDate} title={habit.name + " · " + selectedDate}
            icon="🌱" label="Open reflection page" seed={noteDraft} />
          <textarea
            rows={2}
            placeholder="Write a quick reflection or journal note for this day..."
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={() => setHabitNote(habit.id, selectedDate, noteDraft)}
          />
        </div>
      </div>
    </div>
  );
}
