import { useEffect, useState } from "react";
import { CloseIcon } from "../common/Icons.jsx";
import { getHabitColor, HABIT_COLORS, HABIT_EMOJIS } from "../../utils/habits.js";
import "./HabitModals.css";

export default function HabitFormModal({ open, initialHabit = null, onClose, onSave }) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🔥");
  const [color, setColor] = useState("blue");
  const [type, setType] = useState("check");
  const [target, setTarget] = useState(1);
  const [unit, setUnit] = useState("");

  useEffect(() => {
    if (!open) return;
    if (initialHabit) {
      setName(initialHabit.name || "");
      setEmoji(initialHabit.emoji || "🔥");
      setColor(initialHabit.color || "blue");
      setType(initialHabit.type || "check");
      setTarget(initialHabit.target || 1);
      setUnit(initialHabit.unit || "");
    } else {
      setName("");
      setEmoji("🔥");
      setColor("blue");
      setType("check");
      setTarget(1);
      setUnit("");
    }
  }, [open, initialHabit]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleTypeSelect = (nextType) => {
    setType(nextType);
    if (nextType === "check") {
      setTarget(1);
      setUnit("");
    } else if (nextType === "count") {
      if (target <= 1) setTarget(8);
      if (!unit || unit === "min") setUnit("times");
    } else if (nextType === "timer") {
      if (target <= 1) setTarget(30);
      setUnit("min");
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      emoji,
      color,
      type,
      target: type === "check" ? 1 : Number(target),
      unit: type === "check" ? "" : unit.trim(),
    });
    onClose();
  };

  return (
    <div
      className="habit-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={initialHabit ? "Edit habit" : "Create habit"}
    >
      <form className="habit-modal-card" onSubmit={handleSubmit}>
        <div className="habit-modal-head">
          <h2>{initialHabit ? "Edit habit" : "New habit"}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>

        <input
          type="text"
          className="habit-modal-title-input"
          autoFocus
          placeholder="Habit name (e.g. Read 20 pages)"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        {/* Icon / Emoji Picker */}
        <div className="habit-form-group">
          <span className="habit-form-label">Icon</span>
          <div className="habit-emoji-row">
            {HABIT_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                className={`habit-emoji-btn ${emoji === em ? "active" : ""}`}
                onClick={() => setEmoji(em)}
              >
                {em}
              </button>
            ))}
          </div>
        </div>

        <label className="habit-target-field">Custom emoji or symbol
          <input placeholder="Paste an emoji or symbol" maxLength={24}
            value={HABIT_EMOJIS.includes(emoji) ? "" : emoji}
            onChange={event => setEmoji(event.target.value)} />
        </label>
        {/* Color Picker */}
        <div className="habit-form-group">
          <span className="habit-form-label">Color</span>
          <div className="habit-color-row">
            <label className="custom-habit-color">Custom <input type="color" value={getHabitColor(color).hex} onChange={event => setColor(event.target.value)} /></label>
            {HABIT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`habit-color-swatch ${color === c.id ? "active" : ""}`}
                style={{ background: c.hex }}
                onClick={() => setColor(c.id)}
                title={c.label}
                aria-label={c.label}
              />
            ))}
          </div>
        </div>

        {/* Tracking Mode */}
        <div className="habit-form-group">
          <span className="habit-form-label">Tracking type</span>
          <div className="habit-type-row">
            {[
              { id: "check", label: "Yes / No" },
              { id: "count", label: "Count goal" },
              { id: "timer", label: "Timer" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={`habit-type-btn ${type === t.id ? "active" : ""}`}
                onClick={() => handleTypeSelect(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {type === "timer" && <fieldset className="habit-duration"><legend>Daily timer goal</legend>
          {[["Hours", 3600], ["Minutes", 60], ["Seconds", 1]].map(([label, scale]) => {
            const total = Math.round(target * 60);
            const part = Math.floor(total / scale) % (scale === 3600 ? Infinity : 60);
            return <label key={label} className="habit-target-field">{label}
              <input type="number" min="0" max={scale === 3600 ? 999 : 59} inputMode="numeric"
                value={part || ""} placeholder="0" onChange={event => {
                  const next = Number(event.target.value);
                  if (Number.isInteger(next) && next >= 0 && next <= (scale === 3600 ? 999 : 59)) {
                    setTarget((total + (next - part) * scale) / 60);
                  }
                }} />
            </label>;
          })}
        </fieldset>}
        {type === "count" && (
          <div className="habit-target-row">
            <div className="habit-target-field">
              <label htmlFor="habit-target-input">Daily goal</label>
              <input
                id="habit-target-input"
                type="number"
                min={1}
                max={999}
                value={target}
                onChange={(e) => setTarget(Number(e.target.value))}
              />
            </div>
            <div className="habit-target-field">
              <label htmlFor="habit-unit-input">Unit</label>
              <input
                id="habit-unit-input"
                type="text"
                placeholder={type === "timer" ? "min" : "pages, glasses..."}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="habit-modal-actions">
          <button type="button" className="text-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-btn" disabled={!name.trim() || target <= 0}>
            {initialHabit ? "Save changes" : "Create habit"}
          </button>
        </div>
      </form>
    </div>
  );
}
