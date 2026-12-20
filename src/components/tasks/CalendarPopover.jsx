import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { REPEAT_OPTIONS, todayISO } from "../../utils/date.js";
import "./CalendarPopover.css";

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const HOURS_12 = ["12", "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11"];
const MINUTES = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];

const toISO = (date) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
};

const parseISO = (str) => {
  if (!str) return null;
  const d = new Date(`${str}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

const shortDayName = (date) =>
  date.toLocaleDateString(undefined, { weekday: "short" });

const shortMonthDay = (date) =>
  date.toLocaleDateString(undefined, { day: "numeric", month: "short" });

const getQuickPresets = () => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  const saturday = new Date(today);
  const daysUntilSat = (6 - today.getDay() + 7) % 7;
  saturday.setDate(today.getDate() + daysUntilSat);

  const nextMonday = new Date(today);
  const daysSinceMon = (today.getDay() + 6) % 7;
  nextMonday.setDate(today.getDate() - daysSinceMon + 7);

  return [
    { id: "today", label: "Today", hint: shortDayName(today), iso: toISO(today), tone: "green" },
    { id: "tomorrow", label: "Tomorrow", hint: shortDayName(tomorrow), iso: toISO(tomorrow), tone: "amber" },
    { id: "weekend", label: "Weekend", hint: shortDayName(saturday), iso: toISO(saturday), tone: "blue" },
    { id: "next-week", label: "Next week", hint: shortMonthDay(nextMonday), iso: toISO(nextMonday), tone: "purple" },
  ];
};

const buildMonthGrid = (year, month) => {
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startOffset = (firstOfMonth.getDay() + 6) % 7;

  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, month, day);
    cells.push({
      day,
      iso: toISO(d),
      isWeekend: d.getDay() === 0 || d.getDay() === 6,
    });
  }
  return cells;
};

const parseTimeParts = (reminderVal) => {
  if (!reminderVal) return { hour12: "09", minute: "00", period: "AM" };

  const ampmMatch = reminderVal.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    const h = String(Math.min(12, Math.max(1, Number(ampmMatch[1])))).padStart(2, "0");
    const mRaw = Number(ampmMatch[2]);
    const mSnapped = MINUTES.includes(String(mRaw).padStart(2, "0"))
      ? String(mRaw).padStart(2, "0")
      : String(Math.min(55, Math.max(0, Math.round(mRaw / 5) * 5))).padStart(2, "0");
    return { hour12: h, minute: mSnapped, period: ampmMatch[3].toUpperCase() };
  }

  const dtMatch = reminderVal.match(/T(\d{2}):(\d{2})/);
  if (dtMatch) {
    let h24 = Number(dtMatch[1]);
    const period = h24 >= 12 ? "PM" : "AM";
    h24 = h24 % 12;
    if (h24 === 0) h24 = 12;
    const mRaw = Number(dtMatch[2]);
    const mSnapped = MINUTES.includes(String(mRaw).padStart(2, "0"))
      ? String(mRaw).padStart(2, "0")
      : String(Math.min(55, Math.max(0, Math.round(mRaw / 5) * 5))).padStart(2, "0");
    return { hour12: String(h24).padStart(2, "0"), minute: mSnapped, period };
  }

  return { hour12: "09", minute: "00", period: "AM" };
};

export default function CalendarPopover({
  dueDate = "",
  reminder = "",
  repeat = "none",
  onChangeDueDate,
  onChangeReminder,
  onChangeRepeat,
  onClose,
}) {
  const popoverRef = useRef(null);
  const wheelAccumRef = useRef(0);
  const presets = useMemo(getQuickPresets, []);
  const initialDate = parseISO(dueDate) || new Date();
  const initialTime = useMemo(() => parseTimeParts(reminder), [reminder]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [activePanel, setActivePanel] = useState(null); // "time" | "repeat" | null

  const [hour12, setHour12] = useState(initialTime.hour12);
  const [minute, setMinute] = useState(initialTime.minute);
  const [period, setPeriod] = useState(initialTime.period);

  const [placement, setPlacement] = useState("bottom");
  const [horizontalShift, setHorizontalShift] = useState(0);

  const todayStr = todayISO();

  const updatePosition = () => {
    const el = popoverRef.current;
    if (!el || !el.parentElement) return;

    const parentRect = el.parentElement.getBoundingClientRect();
    const popRect = el.getBoundingClientRect();
    const margin = 12;
    const popHeight = popRect.height || 310;
    const popWidth = popRect.width || 430;

    const spaceBelow = window.innerHeight - parentRect.bottom - margin;
    const spaceAbove = parentRect.top - margin;

    if (spaceBelow < popHeight && spaceAbove > spaceBelow) {
      setPlacement("top");
    } else {
      setPlacement("bottom");
    }

    const rawLeft = parentRect.right - popWidth;
    if (rawLeft < margin) {
      setHorizontalShift(margin - rawLeft);
    } else {
      setHorizontalShift(0);
    }
  };

  useLayoutEffect(() => {
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (activePanel) setActivePanel(null);
        else onClose?.();
      }
    };
    const onOutsideClick = (e) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target) &&
        !popoverRef.current.parentElement?.contains(e.target)
      ) {
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onOutsideClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onOutsideClick);
    };
  }, [activePanel, onClose]);

  const selectDate = (isoStr) => {
    onChangeDueDate?.(isoStr);
    const parsed = parseISO(isoStr);
    if (parsed) {
      setViewYear(parsed.getFullYear());
      setViewMonth(parsed.getMonth());
    }
  };

  const shiftMonth = (delta) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const handleMonthWheel = (e) => {
    e.preventDefault();
    e.stopPropagation();

    wheelAccumRef.current += e.deltaY;
    const threshold = 35;

    if (wheelAccumRef.current >= threshold) {
      shiftMonth(1);
      wheelAccumRef.current = 0;
    } else if (wheelAccumRef.current <= -threshold) {
      shiftMonth(-1);
      wheelAccumRef.current = 0;
    }
  };

  const resetToCurrentMonth = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  };

  const applyTimeSelection = (nextHour, nextMinute, nextPeriod) => {
    setHour12(nextHour);
    setMinute(nextMinute);
    setPeriod(nextPeriod);

    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }

    const targetDate = dueDate || todayStr;
    let h24 = Number(nextHour) % 12;
    if (nextPeriod === "PM") h24 += 12;
    const hh24 = String(h24).padStart(2, "0");
    onChangeReminder?.(`${targetDate}T${hh24}:${nextMinute}`);
  };

  const selectRepeat = (value) => {
    if (value !== "none" && !dueDate) resetToCurrentMonth();
    onChangeRepeat?.(value);
    setActivePanel(null);
  };

  const currentMonthCells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const monthTitle = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });

  const formattedTimeLabel = reminder ? `${hour12}:${minute} ${period}` : "Time";
  const activeRepeatLabel = REPEAT_OPTIONS.find((o) => o.value === repeat)?.label || "Repeat";

  return (
    <div
      ref={popoverRef}
      className={`cal-popover placement-${placement}`}
      style={{ transform: `translateX(${horizontalShift}px)` }}
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-label="Schedule due date, time, and repeat"
    >
      <div className="cal-split-layout">
        {/* Left Column: Quick Presets + Time & Repeat */}
        <div className="cal-left-col">
          <div className="cal-presets">
            {presets.map((p) => {
              const active = dueDate === p.iso;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`cal-preset-row ${active ? "active" : ""}`}
                  onClick={() => selectDate(p.iso)}
                >
                  <span className={`cal-preset-icon tone-${p.tone}`} aria-hidden="true">
                    {p.id === "today" && (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="3" y="4" width="18" height="17" rx="4" />
                        <path d="M3 9h18" />
                        <text x="12" y="17.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="currentColor" stroke="none">
                          {new Date().getDate()}
                        </text>
                      </svg>
                    )}
                    {p.id === "tomorrow" && (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="4.5" />
                        <path d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77" />
                      </svg>
                    )}
                    {p.id === "weekend" && (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" />
                        <path d="M3 11h18v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5Z" />
                        <path d="M6 18v2M18 18v2" />
                      </svg>
                    )}
                    {p.id === "next-week" && (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="3" y="4" width="14" height="14" rx="3.5" />
                        <path d="M15 17h6m-3-3 3 3-3 3" />
                      </svg>
                    )}
                  </span>
                  <span className="cal-preset-label">{p.label}</span>
                  <span className="cal-preset-hint">{p.hint}</span>
                </button>
              );
            })}
          </div>

          <div className="cal-left-footer">
            <button
              type="button"
              className={`cal-pill-btn ${reminder ? "has-val" : ""} ${activePanel === "time" ? "open" : ""}`}
              onClick={() => setActivePanel((prev) => (prev === "time" ? null : "time"))}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              <span>{formattedTimeLabel}</span>
            </button>

            <button
              type="button"
              className={`cal-pill-btn ${repeat !== "none" ? "has-val" : ""} ${activePanel === "repeat" ? "open" : ""}`}
              onClick={() => setActivePanel((prev) => (prev === "repeat" ? null : "repeat"))}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4" />
              </svg>
              <span>{repeat !== "none" ? activeRepeatLabel : "Repeat"}</span>
            </button>

            {dueDate && (
              <button
                type="button"
                className="cal-clear-all-btn"
                onClick={() => {
                  onChangeDueDate?.("");
                  onChangeReminder?.("");
                  onChangeRepeat?.("none");
                }}
              >
                Clear schedule
              </button>
            )}
          </div>
        </div>

        {/* Right Column: Wheel-Scrollable Month Grid OR Direct Time / Repeat Drawer */}
        <div
          className="cal-right-col"
          onWheel={activePanel ? undefined : handleMonthWheel}
          title={!activePanel ? "Scroll wheel to change month" : undefined}
        >
          {activePanel === "time" ? (
            <div className="cal-inline-panel">
              <div className="cal-panel-head">
                <span>Select time</span>
                <button type="button" className="cal-back-btn" onClick={() => setActivePanel(null)}>
                  Done
                </button>
              </div>
              <div className="cal-time-controls">
                <select
                  aria-label="Hour"
                  value={hour12}
                  onChange={(e) => applyTimeSelection(e.target.value, minute, period)}
                >
                  {HOURS_12.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
                <span className="cal-time-colon">:</span>
                <select
                  aria-label="Minute"
                  value={minute}
                  onChange={(e) => applyTimeSelection(hour12, e.target.value, period)}
                >
                  {MINUTES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <div className="cal-ampm-group">
                  {["AM", "PM"].map((ap) => (
                    <button
                      key={ap}
                      type="button"
                      className={`cal-ampm-btn ${period === ap ? "active" : ""}`}
                      onClick={() => applyTimeSelection(hour12, minute, ap)}
                    >
                      {ap}
                    </button>
                  ))}
                </div>
              </div>
              {reminder && (
                <button
                  type="button"
                  className="cal-clear-btn"
                  onClick={() => {
                    onChangeReminder?.("");
                    setActivePanel(null);
                  }}
                >
                  Remove time
                </button>
              )}
            </div>
          ) : activePanel === "repeat" ? (
            <div className="cal-inline-panel">
              <div className="cal-panel-head">
                <span>Repeat</span>
                <button type="button" className="cal-back-btn" onClick={() => setActivePanel(null)}>
                  Back
                </button>
              </div>
              <div className="cal-repeat-list" role="listbox" aria-label="Repeat frequency">
                {REPEAT_OPTIONS.map((o) => {
                  const selected = repeat === o.value;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`cal-repeat-option ${selected ? "selected" : ""}`}
                      onClick={() => selectRepeat(o.value)}
                    >
                      <span>{o.label}</span>
                      {selected && <span className="cal-check">✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              <div className="cal-month-header">
                <span className="cal-month-title">{monthTitle}</span>
                <div className="cal-month-nav">
                  <button type="button" className="cal-nav-btn" onClick={() => shiftMonth(-1)} aria-label="Previous month">
                    ‹
                  </button>
                  <button type="button" className="cal-nav-btn dot-btn" onClick={resetToCurrentMonth} aria-label="Current month">
                    <span className="cal-dot" />
                  </button>
                  <button type="button" className="cal-nav-btn" onClick={() => shiftMonth(1)} aria-label="Next month">
                    ›
                  </button>
                </div>
              </div>

              <div className="cal-weekdays">
                {WEEKDAYS.map((d, idx) => (
                  <span key={`${d}-${idx}`} className="cal-weekday">
                    {d}
                  </span>
                ))}
              </div>

              <div className="cal-grid">
                {currentMonthCells.map((cell, idx) => {
                  if (!cell) return <span key={`empty-${idx}`} className="cal-cell empty" />;
                  const isSelected = dueDate === cell.iso;
                  const isToday = cell.iso === todayStr;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      className={`cal-cell ${isSelected ? "selected" : ""} ${isToday ? "today" : ""} ${cell.isWeekend ? "muted-day" : ""}`}
                      onClick={() => selectDate(cell.iso)}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}