import { useEffect, useMemo, useRef, useState } from "react";
import { useTasks } from "../context/TaskContext.jsx";
import useLocalStorage from "../hooks/useLocalStorage.js";
import {
  addDays,
  buildCalendarMonth,
  getTaskDateISO,
  isOverdue,
  iso,
  parseReminderTime,
  startOfWeek,
  todayISO,
} from "../utils/date.js";
import { CheckIcon, StarIcon, CalendarIcon, PlusIcon } from "../components/common/Icons.jsx";
import CreateTaskPanel from "../components/tasks/CreateTaskPanel.jsx";
import CalendarSidebar from "../components/calendar/CalendarSidebar.jsx";
import CalendarTaskModal from "../components/calendar/CalendarTaskModal.jsx";
import {
  HOURS,
  WEEKDAY_SHORT,
  computeTimedEventLayout,
  formatDurationLabel,
  formatHourLabel,
  formatMinutesToDateTimeISO,
  formatMinutesToLabel,
  formatScheduleDayHeading,
  formatTimeRange,
  formatToolbarTitle,
  getListColor,
  groupTasksByDate,
  rescheduleTaskPatch,
  sortDayTasks,
} from "../components/calendar/calendarUtils.js";
import "./CalendarPage.css";

const HOUR_HEIGHT = 52;
const SNAP_MINUTES = 15;
const VIEW_MODES = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "schedule", label: "Schedule" },
];

const snapMinutes = (mins) =>
  Math.max(0, Math.min(1440, Math.round(mins / SNAP_MINUTES) * SNAP_MINUTES));

export default function CalendarPage({
  sidebarOpen,
  isMobile = false,
  onCloseSidebar,
}) {
  const { tasks, lists, toggleTask, updateTask } = useTasks();
  const canDrag =
    !isMobile &&
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    navigator.maxTouchPoints === 0 &&
    !window.matchMedia("(pointer: coarse)").matches;

  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [viewMode, setViewMode] = useLocalStorage(
    "calendar.viewMode",
    isMobile ? "day" : "week"
  ); // "day" | "week" | "month" | "schedule"
  const [hiddenListIds, setHiddenListIds] = useState([]);
  const [showCompleted, setShowCompleted] = useState(true);
  const [activeTaskId, setActiveTaskId] = useState(null);
  const [createDraft, setCreateDraft] = useState(null); // { dueDate, reminder, duration } | null
  const [dragOverKey, setDragOverKey] = useState(null);
  const [dragCreate, setDragCreate] = useState(null); // { dateISO, startMin, endMin }
  const [resizingEvent, setResizingEvent] = useState(null); // { taskId, duration }
  const [nowMinutes, setNowMinutes] = useState(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });

  const timeScrollRef = useRef(null);
  const suppressClickRef = useRef(false);
  const resizingRef = useRef(false);
  const monthWheelAccumRef = useRef(0);
  const monthWheelLockRef = useRef(0);
  const prevIsMobileRef = useRef(isMobile);

  // Honor the phone default on the first visit, while still allowing users to
  // choose Week manually after the calendar has mounted.
  useEffect(() => {
    if (isMobile && localStorage.getItem("calendar.viewMode") === '"week"') {
      setViewMode("day");
    }
  }, []);

  useEffect(() => {
    if (isMobile && !prevIsMobileRef.current && viewMode === "week") {
      setViewMode("day");
    }
    prevIsMobileRef.current = isMobile;
  }, [isMobile, viewMode, setViewMode]);

  useEffect(() => {
    const timer = setInterval(() => {
      const n = new Date();
      setNowMinutes(n.getHours() * 60 + n.getMinutes());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if ((viewMode === "week" || viewMode === "day") && timeScrollRef.current) {
      const targetHour = Math.max(0, Math.min(18, new Date().getHours() - 2));
      timeScrollRef.current.scrollTop = targetHour * HOUR_HEIGHT;
    }
  }, [viewMode]);

  const todayStr = todayISO();
  const visibleListIds = useMemo(
    () => lists.map((l) => l.id).filter((id) => !hiddenListIds.includes(id)),
    [lists, hiddenListIds]
  );

  const filteredByListAndCompletion = useMemo(() => {
    const validListIds = new Set(lists.map((l) => l.id));
    const allowed = new Set(visibleListIds);
    const fallbackId = lists[0]?.id;

    return tasks.filter((t) => {
      const effectiveListId = validListIds.has(t.listId) ? t.listId : fallbackId;
      if (effectiveListId && !allowed.has(effectiveListId)) return false;
      if (!showCompleted && t.completed) return false;
      return true;
    });
  }, [tasks, lists, visibleListIds, showCompleted]);

  const scheduledTasks = useMemo(
    () => filteredByListAndCompletion.filter((t) => Boolean(getTaskDateISO(t))),
    [filteredByListAndCompletion]
  );

  const unscheduledTasks = useMemo(
    () => filteredByListAndCompletion.filter((t) => !getTaskDateISO(t)),
    [filteredByListAndCompletion]
  );

  const tasksByDate = useMemo(() => groupTasksByDate(scheduledTasks), [scheduledTasks]);

  const taskDatesSet = useMemo(() => {
    const set = new Set();
    for (const [k, arr] of tasksByDate.entries()) {
      if (arr.length > 0) set.add(k);
    }
    return set;
  }, [tasksByDate]);

  const weekDays = useMemo(() => {
    const start = startOfWeek(anchorDate, 0);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [anchorDate]);

  const weekDatesSet = useMemo(() => new Set(weekDays.map((d) => iso(d))), [weekDays]);

  const monthCells = useMemo(
    () => buildCalendarMonth(anchorDate.getFullYear(), anchorDate.getMonth(), 0),
    [anchorDate]
  );

  const shiftPeriod = (dir) => {
    if (viewMode === "day") {
      setAnchorDate((d) => addDays(d, dir));
    } else if (viewMode === "week") {
      setAnchorDate((d) => addDays(d, dir * 7));
    } else if (viewMode === "month") {
      setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + dir, 1));
    } else {
      setAnchorDate((d) => addDays(d, dir * 7));
    }
  };

  const handleMonthWheel = (e) => {
    if (Math.abs(e.deltaY) < 4) return;
    const now = Date.now();
    if (now - monthWheelLockRef.current < 220) {
      monthWheelAccumRef.current = 0;
      return;
    }

    monthWheelAccumRef.current += e.deltaY;
    if (monthWheelAccumRef.current >= 40) {
      shiftPeriod(1);
      monthWheelAccumRef.current = 0;
      monthWheelLockRef.current = now;
    } else if (monthWheelAccumRef.current <= -40) {
      shiftPeriod(-1);
      monthWheelAccumRef.current = 0;
      monthWheelLockRef.current = now;
    }
  };

  const handleToggleList = (listId, forceVisible = false) => {
    setHiddenListIds((prev) => {
      if (forceVisible) return prev.filter((id) => id !== listId);
      return prev.includes(listId) ? prev.filter((id) => id !== listId) : [...prev, listId];
    });
  };

  const handleDragStart = (e, task) => {
    e.stopPropagation();
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", JSON.stringify({ taskId: task.id }));
  };

  const handleDropOnTarget = (e, targetISO, targetHour = null, clearReminder = false) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverKey(null);
    try {
      const raw = e.dataTransfer.getData("text/plain");
      if (!raw) return;
      const { taskId } = JSON.parse(raw);
      const task = tasks.find((t) => t.id === taskId);
      if (!task) return;
      const patch = clearReminder
        ? { dueDate: targetISO, reminder: "", reminded: false }
        : rescheduleTaskPatch(task, targetISO, targetHour);
      updateTask(task.id, patch);
    } catch {
      // Ignore invalid drops
    }
  };

  const openCreateModal = (dateISO = iso(anchorDate), reminder = "", duration = 60) => {
    setCreateDraft({
      dueDate: dateISO,
      reminder,
      duration,
    });
  };

  // Google Calendar drag-down on time column to create a timed block
  const startColumnDragCreate = (e, dateISO) => {
    if (!canDrag) return;
    if (e.button !== 0) return;
    if (e.target.closest(".cal-timed-event")) return;

    const colRect = e.currentTarget.getBoundingClientRect();
    const startY = e.clientY;
    const rawStartMin = ((startY - colRect.top) / HOUR_HEIGHT) * 60;
    const anchorMin = Math.min(1425, Math.floor(rawStartMin / SNAP_MINUTES) * SNAP_MINUTES);
    let moved = false;

    setDragCreate({
      dateISO,
      startMin: anchorMin,
      endMin: Math.min(1440, anchorMin + 30),
    });

    const onMove = (moveEvent) => {
      if (Math.abs(moveEvent.clientY - startY) > 6) moved = true;
      const curRawMin = ((moveEvent.clientY - colRect.top) / HOUR_HEIGHT) * 60;
      const snappedCur = snapMinutes(curRawMin);
      const startMin = Math.min(anchorMin, snappedCur);
      const endMin = Math.max(anchorMin + SNAP_MINUTES, snappedCur);
      setDragCreate({
        dateISO,
        startMin: Math.max(0, startMin),
        endMin: Math.min(1440, Math.max(startMin + SNAP_MINUTES, endMin)),
      });
    };

    const onUp = (upEvent) => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);

      const endRawMin = ((upEvent.clientY - colRect.top) / HOUR_HEIGHT) * 60;
      const snappedEnd = snapMinutes(endRawMin);
      const startMin = moved ? Math.min(anchorMin, snappedEnd) : Math.floor(anchorMin / 60) * 60;
      const duration = moved
        ? Math.max(SNAP_MINUTES, Math.min(1440 - startMin, Math.max(anchorMin + SNAP_MINUTES, snappedEnd) - startMin))
        : 60;

      setDragCreate(null);
      openCreateModal(dateISO, formatMinutesToDateTimeISO(dateISO, startMin), duration);
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Drag bottom edge of timed event block to adjust duration
  const startEventResize = (e, task, startMinutes, initialDuration) => {
    if (!canDrag) return;
    e.preventDefault();
    e.stopPropagation();

    resizingRef.current = true;
    const startY = e.clientY;
    const baseDur = Math.max(15, Number(initialDuration) || 60);
    let latestDuration = baseDur;

    setResizingEvent({ taskId: task.id, duration: baseDur });

    const onMove = (moveEvent) => {
      const deltaMinutes = ((moveEvent.clientY - startY) / HOUR_HEIGHT) * 60;
      const snapped = snapMinutes(baseDur + deltaMinutes);
      latestDuration = Math.max(SNAP_MINUTES, Math.min(1440 - startMinutes, snapped));
      setResizingEvent({ taskId: task.id, duration: latestDuration });
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      resizingRef.current = false;
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
      setResizingEvent(null);
      updateTask(task.id, { duration: latestDuration });
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const renderTaskChip = (task, { compact = false, showTime = true } = {}) => {
    const color = getListColor(lists, task.listId);
    const timeInfo = showTime ? parseReminderTime(task.reminder) : null;
    const overdue = isOverdue(task);

    return (
      <div
        key={task.id}
        draggable={canDrag}
        onDragStart={(e) => handleDragStart(e, task)}
        onClick={(e) => {
          e.stopPropagation();
          setActiveTaskId(task.id);
        }}
        className={`cal-task-chip ${task.completed ? "completed" : ""} ${
          overdue ? "overdue" : ""
        } ${compact ? "compact" : ""}`}
        style={{
          background: color.bg,
          borderLeftColor: overdue ? "var(--accent)" : color.border,
          color: color.text,
        }}
        title={task.title}
      >
        <button
          type="button"
          className={`cal-chip-check ${task.completed ? "checked" : ""}`}
          aria-label={task.completed ? "Mark incomplete" : "Complete task"}
          onClick={(e) => {
            e.stopPropagation();
            toggleTask(task.id);
          }}
        >
          {task.completed && <CheckIcon size={9} />}
        </button>

        {timeInfo && <span className="cal-chip-time">{timeInfo.label}</span>}
        <span className="cal-chip-title">{task.title}</span>
        {task.starred && (
          <span className="cal-chip-star" aria-label="Starred">
            <StarIcon />
          </span>
        )}
      </div>
    );
  };

  const renderTimeGrid = (days) => {
    const gutterWidth = isMobile ? 46 : 64;

    return (
      <div className="cal-timegrid-wrap">
        {/* Sticky column headers + All-day strip */}
        <div
          className="cal-timegrid-header"
          style={{ gridTemplateColumns: `${gutterWidth}px repeat(${days.length}, minmax(0, 1fr))` }}
        >
          <div className="cal-gutter-head">IST</div>
          {days.map((d) => {
            const dISO = iso(d);
            const isToday = dISO === todayStr;
            const isSelected = dISO === iso(anchorDate);
            return (
              <div
                key={dISO}
                className={`cal-day-col-head ${isToday ? "today" : ""} ${
                  isSelected ? "selected" : ""
                }`}
              >
                <span className="cal-day-name">{WEEKDAY_SHORT[d.getDay()]}</span>
                <button
                  type="button"
                  className="cal-day-num"
                  onClick={() => {
                    setAnchorDate(d);
                    if (days.length > 1) setViewMode("day");
                  }}
                  title="Open day view"
                >
                  {d.getDate()}
                </button>
              </div>
            );
          })}

          <div className="cal-allday-gutter">All-day</div>
          {days.map((d) => {
            const dISO = iso(d);
            const dayTasks = sortDayTasks(tasksByDate.get(dISO) || []).filter(
              (t) => !parseReminderTime(t.reminder)
            );
            const dropKey = `allday-${dISO}`;
            return (
              <div
                key={dropKey}
                className={`cal-allday-cell ${dragOverKey === dropKey ? "drag-over" : ""}`}
                onClick={() => openCreateModal(dISO, "", 60)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverKey(dropKey);
                }}
                onDragLeave={() => setDragOverKey((prev) => (prev === dropKey ? null : prev))}
                onDrop={(e) => handleDropOnTarget(e, dISO, null, true)}
              >
                {dayTasks.map((t) => renderTaskChip(t, { compact: true, showTime: false }))}
              </div>
            );
          })}
        </div>

        {/* Scrollable 24-hour grid */}
        <div ref={timeScrollRef} className="cal-timegrid-scroll">
          <div
            className="cal-timegrid-body"
            style={{ gridTemplateColumns: `${gutterWidth}px repeat(${days.length}, minmax(0, 1fr))` }}
          >
            <div className="cal-hour-gutter">
              {HOURS.map((h) => (
                <div key={h} className="cal-hour-label" style={{ height: HOUR_HEIGHT }}>
                  <span>{formatHourLabel(h)}</span>
                </div>
              ))}
            </div>

            {days.map((d) => {
              const dISO = iso(d);
              const isToday = dISO === todayStr;
              const timedTasks = sortDayTasks(tasksByDate.get(dISO) || []).filter((t) =>
                Boolean(parseReminderTime(t.reminder))
              );
              const layoutEvents = computeTimedEventLayout(timedTasks);
              const activeDragPreview =
                dragCreate && dragCreate.dateISO === dISO ? dragCreate : null;

              return (
                <div
                  key={dISO}
                  className={`cal-day-column ${isToday ? "today" : ""}`}
                  onMouseDown={canDrag ? (e) => startColumnDragCreate(e, dISO) : undefined}
                >
                  {HOURS.map((h) => {
                    const slotKey = `slot-${dISO}-${h}`;
                    return (
                      <div
                        key={h}
                        className={`cal-hour-slot ${dragOverKey === slotKey ? "drag-over" : ""}`}
                        style={{ height: HOUR_HEIGHT }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverKey(slotKey);
                        }}
                        onDragLeave={() =>
                          setDragOverKey((prev) => (prev === slotKey ? null : prev))
                        }
                        onDrop={(e) => handleDropOnTarget(e, dISO, h, false)}
                      />
                    );
                  })}

                  {/* Positioned + resizable timed tasks */}
                  <div className="cal-timed-layer">
                    {layoutEvents.map(({ task, start, dur, col, totalCols }) => {
                      const activeDur =
                        resizingEvent && resizingEvent.taskId === task.id
                          ? resizingEvent.duration
                          : dur;
                      const topPx = (start / 60) * HOUR_HEIGHT;
                      const heightPx = Math.max(24, (activeDur / 60) * HOUR_HEIGHT - 2);
                      const widthPct = 100 / totalCols;
                      const leftPct = col * widthPct;
                      const color = getListColor(lists, task.listId);
                      const overdue = isOverdue(task);
                      const timeRange = formatTimeRange(task.reminder, activeDur);

                      return (
                        <div
                          key={task.id}
                          draggable={canDrag && !resizingEvent}
                          onDragStart={(e) => {
                            if (resizingRef.current || e.target.closest(".cal-event-resize-handle")) {
                              e.preventDefault();
                              return;
                            }
                            handleDragStart(e, task);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressClickRef.current) return;
                            setActiveTaskId(task.id);
                          }}
                          className={`cal-timed-event ${task.completed ? "completed" : ""} ${
                            resizingEvent?.taskId === task.id ? "resizing" : ""
                          }`}
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 5px)`,
                            background: color.bg,
                            borderLeftColor: overdue ? "var(--accent)" : color.border,
                            color: color.text,
                          }}
                          title={`${timeRange} · ${task.title}`}
                        >
                          <div className="cal-timed-event-row">
                            <button
                              type="button"
                              className={`cal-chip-check ${task.completed ? "checked" : ""}`}
                              aria-label={task.completed ? "Mark incomplete" : "Complete task"}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleTask(task.id);
                              }}
                            >
                              {task.completed && <CheckIcon size={9} />}
                            </button>
                            <span className="cal-timed-title">{task.title}</span>
                          </div>
                          {heightPx >= 36 && (
                            <div className="cal-timed-meta">
                              {timeRange} ({formatDurationLabel(activeDur)})
                            </div>
                          )}
                          {canDrag && (
                            <div
                              className="cal-event-resize-handle"
                              title="Drag to resize duration"
                              onMouseDown={(e) => startEventResize(e, task, start, activeDur)}
                              onClick={(e) => e.stopPropagation()}
                            />
                          )}
                        </div>
                      );
                    })}

                    {/* Live drag-down create preview */}
                    {activeDragPreview && (
                      <div
                        className="cal-drag-create-preview"
                        style={{
                          top: `${(activeDragPreview.startMin / 60) * HOUR_HEIGHT}px`,
                          height: `${Math.max(
                            18,
                            ((activeDragPreview.endMin - activeDragPreview.startMin) / 60) *
                              HOUR_HEIGHT
                          )}px`,
                        }}
                      >
                        <div className="cal-drag-preview-title">New task</div>
                        <div className="cal-drag-preview-time">
                          {formatMinutesToLabel(activeDragPreview.startMin)} –{" "}
                          {activeDragPreview.endMin === 1440
                            ? "12:00 AM"
                            : formatMinutesToLabel(activeDragPreview.endMin)}{" "}
                          (
                          {formatDurationLabel(
                            activeDragPreview.endMin - activeDragPreview.startMin
                          )}
                          )
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Live current time line */}
                  {isToday && (
                    <div
                      className="cal-now-line"
                      style={{ top: `${(nowMinutes / 60) * HOUR_HEIGHT}px` }}
                      aria-hidden="true"
                    >
                      <span className="cal-now-dot" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderMonthView = () => {
    return (
      <div className="cal-month-wrap" onWheel={handleMonthWheel}>
        <div className="cal-month-weekdays">
          {WEEKDAY_SHORT.map((d) => (
            <div key={d} className="cal-month-weekday">
              {d}
            </div>
          ))}
        </div>

        <div className="cal-month-grid">
          {monthCells.map((cell) => {
            const isToday = cell.iso === todayStr;
            const isSelected = cell.iso === iso(anchorDate);
            const dayTasks = sortDayTasks(tasksByDate.get(cell.iso) || []);
            const visibleSlice = dayTasks.slice(0, isMobile ? 2 : 3);
            const extraCount = dayTasks.length - visibleSlice.length;
            const dropKey = `month-${cell.iso}`;

            return (
              <div
                key={cell.iso}
                className={[
                  "cal-month-cell",
                  cell.inMonth ? "" : "outside",
                  isToday ? "today" : "",
                  isSelected ? "selected" : "",
                  dragOverKey === dropKey ? "drag-over" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => {
                  setAnchorDate(cell.date);
                  if (isMobile) {
                    setViewMode("day");
                  } else {
                    openCreateModal(cell.iso, "", 60);
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverKey(dropKey);
                }}
                onDragLeave={() => setDragOverKey((prev) => (prev === dropKey ? null : prev))}
                onDrop={(e) => handleDropOnTarget(e, cell.iso, null, false)}
              >
                <div className="cal-month-cell-top">
                  <button
                    type="button"
                    className={`cal-month-date-num ${isToday ? "today" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setAnchorDate(cell.date);
                      setViewMode("day");
                    }}
                    title="View day"
                  >
                    {cell.day}
                  </button>
                  <button
                    type="button"
                    className="cal-month-add-btn"
                    aria-label={`Add task on ${cell.iso}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      openCreateModal(cell.iso, "", 60);
                    }}
                  >
                    <PlusIcon />
                  </button>
                </div>

                <div className="cal-month-events">
                  {visibleSlice.map((t) => renderTaskChip(t, { compact: true, showTime: !isMobile }))}
                  {extraCount > 0 && (
                    <button
                      type="button"
                      className="cal-more-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAnchorDate(cell.date);
                        setViewMode("day");
                      }}
                    >
                      +{extraCount} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderScheduleView = () => {
    const sortedDates = Array.from(tasksByDate.keys()).sort();

    if (sortedDates.length === 0 && unscheduledTasks.length === 0) {
      return (
        <div className="cal-schedule-empty">
          <CalendarIcon />
          <p>No tasks in the selected lists.</p>
          <button
            type="button"
            className="primary-btn"
            onClick={() => openCreateModal(todayStr, "", 60)}
          >
            Schedule a task
          </button>
        </div>
      );
    }

    return (
      <div className="cal-schedule-wrap">
        {sortedDates.map((dateISO) => {
          const dayTasks = sortDayTasks(tasksByDate.get(dateISO) || []);
          const heading = formatScheduleDayHeading(dateISO, todayStr);
          const isToday = dateISO === todayStr;

          return (
            <div key={dateISO} className={`cal-schedule-day ${isToday ? "today" : ""}`}>
              <div className="cal-schedule-date-col">
                <span className="cal-schedule-day-num">
                  {new Date(`${dateISO}T00:00:00`).getDate()}
                </span>
                <div>
                  <div className="cal-schedule-main">{heading.main}</div>
                  <div className="cal-schedule-sub">{heading.sub}</div>
                </div>
              </div>

              <div className="cal-schedule-items">
                {dayTasks.map((t) => {
                  const color = getListColor(lists, t.listId);
                  const list = lists.find((l) => l.id === t.listId);
                  const timeInfo = parseReminderTime(t.reminder);
                  const overdue = isOverdue(t);

                  return (
                    <div
                      key={t.id}
                      className={`cal-schedule-row ${t.completed ? "completed" : ""}`}
                      onClick={() => setActiveTaskId(t.id)}
                    >
                      <span
                        className="cal-schedule-dot"
                        style={{ background: overdue ? "var(--accent)" : color.dot }}
                      />
                      <button
                        type="button"
                        className={`check small ${t.completed ? "checked-state" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTask(t.id);
                        }}
                        aria-label={t.completed ? "Mark incomplete" : "Complete task"}
                      />
                      <span className="cal-schedule-time">
                        {timeInfo ? formatTimeRange(t.reminder, t.duration || 60) : "All day"}
                      </span>
                      <span className="cal-schedule-title">{t.title}</span>
                      {overdue && <span className="cal-schedule-overdue">Overdue</span>}
                      <span
                        className="cal-schedule-list"
                        style={{ color: color.text, background: color.bg }}
                      >
                        {list?.name || "My Tasks"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {unscheduledTasks.length > 0 && (
          <div className="cal-schedule-day">
            <div className="cal-schedule-date-col">
              <span className="cal-schedule-day-num">—</span>
              <div>
                <div className="cal-schedule-main">Unscheduled</div>
                <div className="cal-schedule-sub">From Todo (no due date)</div>
              </div>
            </div>

            <div className="cal-schedule-items">
              {unscheduledTasks.map((t) => {
                const color = getListColor(lists, t.listId);
                const list = lists.find((l) => l.id === t.listId);
                return (
                  <div
                    key={t.id}
                    className={`cal-schedule-row ${t.completed ? "completed" : ""}`}
                    onClick={() => setActiveTaskId(t.id)}
                  >
                    <span className="cal-schedule-dot" style={{ background: color.dot }} />
                    <button
                      type="button"
                      className={`check small ${t.completed ? "checked-state" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTask(t.id);
                      }}
                      aria-label={t.completed ? "Mark incomplete" : "Complete task"}
                    />
                    <span className="cal-schedule-time">No date</span>
                    <span className="cal-schedule-title">{t.title}</span>
                    <span
                      className="cal-schedule-list"
                      style={{ color: color.text, background: color.bg }}
                    >
                      {list?.name || "My Tasks"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const toolbarTitle = formatToolbarTitle(viewMode, anchorDate, weekDays);
  const defaultListId = visibleListIds[0] || lists[0]?.id || "my-tasks";

  return (
    <div className="calendar-page">
      <CalendarSidebar
        isOpen={sidebarOpen}
        isMobile={isMobile}
        canDrag={canDrag}
        onClose={onCloseSidebar}
        anchorDate={anchorDate}
        viewMode={viewMode}
        weekDatesSet={weekDatesSet}
        visibleListIds={visibleListIds}
        showCompleted={showCompleted}
        taskDatesSet={taskDatesSet}
        onSelectDate={(d) => {
          setAnchorDate(d);
          if (isMobile && onCloseSidebar) onCloseSidebar();
        }}
        onToggleList={handleToggleList}
        onToggleShowCompleted={() => setShowCompleted((prev) => !prev)}
        onCreateTask={() => {
          openCreateModal(iso(anchorDate), "", 60);
          if (isMobile && onCloseSidebar) onCloseSidebar();
        }}
        onOpenTask={(id) => {
          setActiveTaskId(id);
          if (isMobile && onCloseSidebar) onCloseSidebar();
        }}
      />

      <main className="cal-main">
        {/* Google Calendar Toolbar */}
        <div className="cal-toolbar">
          <div className="cal-toolbar-left">
            <button
              type="button"
              className="cal-today-btn"
              onClick={() => setAnchorDate(new Date())}
            >
              Today
            </button>

            {viewMode !== "schedule" && (
              <div className="cal-nav-arrows">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => shiftPeriod(-1)}
                  aria-label="Previous"
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => shiftPeriod(1)}
                  aria-label="Next"
                >
                  ›
                </button>
              </div>
            )}

            <h1 className="cal-toolbar-title">{toolbarTitle}</h1>
          </div>

          <div className="cal-toolbar-right">
            {unscheduledTasks.length > 0 && viewMode !== "schedule" && (
              <button
                type="button"
                className="cal-unscheduled-pill"
                onClick={() => setViewMode("schedule")}
                title="View unscheduled tasks from Todo"
              >
                {unscheduledTasks.length} unscheduled
              </button>
            )}

            <div className="cal-view-switcher" role="tablist" aria-label="Calendar view">
              {VIEW_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={viewMode === m.id}
                  className={`cal-view-btn ${viewMode === m.id ? "active" : ""}`}
                  onClick={() => setViewMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Active Calendar Surface */}
        <div className="cal-surface">
          {viewMode === "week" && renderTimeGrid(weekDays)}
          {viewMode === "day" && renderTimeGrid([anchorDate])}
          {viewMode === "month" && renderMonthView()}
          {viewMode === "schedule" && renderScheduleView()}
        </div>
      </main>

      {createDraft && (
        <CreateTaskPanel
          onClose={() => setCreateDraft(null)}
          defaultList={defaultListId}
          defaultDueDate={createDraft.dueDate}
          defaultReminder={createDraft.reminder}
          defaultDuration={createDraft.duration}
        />
      )}

      {activeTaskId && (
        <CalendarTaskModal
          taskId={activeTaskId}
          onClose={() => setActiveTaskId(null)}
        />
      )}
    </div>
  );
}
