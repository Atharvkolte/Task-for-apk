import { SidebarPin } from "../layout/SidebarMode.jsx";
import { useEffect, useMemo, useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import { buildCalendarMonth, getTaskDateISO, iso, todayISO } from "../../utils/date.js";
import { PlusIcon, CheckIcon, ChevronIcon } from "../common/Icons.jsx";
import CreateListModal from "../tasks/CreateListModal.jsx";
import { WEEKDAY_MINI, getListColor } from "./calendarUtils.js";
import "./CalendarSidebar.css";

export default function CalendarSidebar({
  isOpen,
  isMobile = false,
  onClose,
  canDrag = true,
  anchorDate,
  viewMode,
  weekDatesSet,
  visibleListIds,
  showCompleted,
  taskDatesSet,
  onSelectDate,
  onToggleList,
  onToggleShowCompleted,
  onCreateTask,
  onOpenTask,
  onDragStartTask,
  onDragEndTask,
  onTouchDragStartTask,
  shouldSuppressClick,
}) {
  const { lists, tasks, addList, toggleTask, updateTask } = useTasks();
  const [miniMonthDate, setMiniMonthDate] = useState(
    () => new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1)
  );
  const [listsOpen, setListsOpen] = useState(true);
  const [unscheduledOpen, setUnscheduledOpen] = useState(true);
  const [creatingList, setCreatingList] = useState(false);

  useEffect(() => {
    setMiniMonthDate(new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1));
  }, [anchorDate.getFullYear(), anchorDate.getMonth()]);

  const miniCells = useMemo(
    () => buildCalendarMonth(miniMonthDate.getFullYear(), miniMonthDate.getMonth(), 0),
    [miniMonthDate]
  );

  const todayStr = todayISO();
  const selectedISO = iso(anchorDate);
  const miniTitle = miniMonthDate.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const shiftMiniMonth = (delta) => {
    setMiniMonthDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1)
    );
  };

  const countForList = (id) =>
    tasks.filter((t) => t.listId === id && !t.completed).length;

  const maybeCloseDrawer = () => {
    if (isMobile && onClose) {
      onClose();
    }
  };

  const unscheduledTasks = useMemo(() => {
    const validListIds = new Set(lists.map((l) => l.id));
    const allowed = new Set(visibleListIds);
    const fallbackId = lists[0]?.id;

    return tasks.filter((t) => {
      const effectiveListId = validListIds.has(t.listId) ? t.listId : fallbackId;
      if (effectiveListId && !allowed.has(effectiveListId)) return false;
      if (!showCompleted && t.completed) return false;
      return !getTaskDateISO(t);
    });
  }, [tasks, lists, visibleListIds, showCompleted]);

  return (
    <>
      {isMobile && isOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside inert={isOpen ? undefined : ""} className={`sidebar cal-sidebar ${isOpen ? "" : "closed"}`}>
        <div className="sidebar-actions">
          <button
            type="button"
            className="create-btn"
            onClick={() => {
              onCreateTask();
              maybeCloseDrawer();
            }}
          >
            <PlusIcon /> Create
          </button>
          <SidebarPin />
        </div>

        {/* Google Calendar-style Mini Month Navigator */}
        <div className="mini-cal">
          <div className="mini-cal-head">
            <span className="mini-cal-title">{miniTitle}</span>
            <div className="mini-cal-nav">
              <button
                type="button"
                className="mini-cal-btn"
                onClick={() => shiftMiniMonth(-1)}
                aria-label="Previous month"
              >
                ‹
              </button>
              <button
                type="button"
                className="mini-cal-btn"
                onClick={() => shiftMiniMonth(1)}
                aria-label="Next month"
              >
                ›
              </button>
            </div>
          </div>

          <div className="mini-cal-weekdays">
            {WEEKDAY_MINI.map((d, idx) => (
              <span key={`${d}-${idx}`}>{d}</span>
            ))}
          </div>

          <div className="mini-cal-grid">
            {miniCells.map((cell) => {
              const isToday = cell.iso === todayStr;
              const isSelected = cell.iso === selectedISO;
              const inActiveWeek = viewMode === "week" && weekDatesSet.has(cell.iso);
              const hasTasks = taskDatesSet.has(cell.iso);

              return (
                <button
                  key={cell.iso}
                  type="button"
                  className={[
                    "mini-cal-cell",
                    cell.inMonth ? "" : "outside",
                    isToday ? "today" : "",
                    isSelected ? "selected" : "",
                    inActiveWeek ? "in-week" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => {
                    onSelectDate(cell.date);
                    maybeCloseDrawer();
                  }}
                  aria-label={cell.iso}
                >
                  <span>{cell.day}</span>
                  {hasTasks && <span className="mini-cal-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Unscheduled tasks from Todo (drag onto calendar or click Today) */}
        <div className="section-head">
          <span>Unscheduled ({unscheduledTasks.length})</span>
          <button
            type="button"
            className={`chev ${unscheduledOpen ? "" : "closed"}`}
            onClick={() => setUnscheduledOpen((prev) => !prev)}
            aria-label="Toggle unscheduled tasks"
          >
            <ChevronIcon />
          </button>
        </div>

        <div className={`lists-collapse ${unscheduledOpen ? "open" : ""}`}>
          <div className="lists-inner">
            {unscheduledTasks.length === 0 ? (
              <p className="cal-unscheduled-empty">All tasks are scheduled</p>
            ) : (
              unscheduledTasks.map((t) => {
                const color = getListColor(lists, t.listId);
                return (
                  <div
                    key={t.id}
                    draggable={canDrag}
                    onTouchStart={(e) => {
                      if (e.touches.length === 1) onTouchDragStartTask?.(t, e.touches[0]);
                    }}
                    onDragStart={(e) => {
                      e.stopPropagation();
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", JSON.stringify({ taskId: t.id }));
                      onDragStartTask?.(t);
                    }}
                    onDragEnd={() => onDragEndTask?.()}
                    onClick={() => {
                      if (shouldSuppressClick?.()) return;
                      onOpenTask?.(t.id);
                      maybeCloseDrawer();
                    }}
                    className={`cal-unscheduled-item ${t.completed ? "completed" : ""}`}
                    style={{ borderLeftColor: color.dot }}
                    title="Drag onto calendar or click to schedule"
                  >
                    <button
                      type="button"
                      draggable={false}
                      className={`check small ${t.completed ? "checked-state" : ""}`}
                      aria-label={t.completed ? "Mark incomplete" : "Complete task"}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTask(t.id);
                      }}
                    />
                    <span className="cal-unscheduled-title">{t.title}</span>
                    <button
                      type="button"
                      draggable={false}
                      className="cal-unscheduled-today-btn"
                      title="Schedule for Today"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateTask(t.id, { dueDate: todayStr });
                      }}
                    >
                      Today
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Lists ("My calendars") filter matching Todo Sidebar */}
        <div className="section-head">
          <span>My lists</span>
          <button
            type="button"
            className={`chev ${listsOpen ? "" : "closed"}`}
            onClick={() => setListsOpen((prev) => !prev)}
            aria-label="Toggle lists"
          >
            <ChevronIcon />
          </button>
        </div>

        <div className={`lists-collapse ${listsOpen ? "open" : ""}`}>
          <div className="lists-inner">
            {lists.map((l) => {
              const checked = visibleListIds.includes(l.id);
              const color = getListColor(lists, l.id);
              const listCount = countForList(l.id);

              return (
                <div
                  key={l.id}
                  role="checkbox"
                  aria-checked={checked}
                  tabIndex={0}
                  className={`nav-item list ${checked ? "checked" : ""}`}
                  onClick={() => onToggleList(l.id)}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                      e.preventDefault();
                      onToggleList(l.id);
                    }
                  }}
                >
                  <span
                    className={`tickbox ${checked ? "checked" : ""}`}
                    style={
                      checked
                        ? { background: color.dot, borderColor: color.dot }
                        : { borderColor: color.dot }
                    }
                  >
                    {checked && <CheckIcon />}
                  </span>
                  <span className="grow list-name">{l.name}</span>
                  {listCount > 0 && <span className="count">{listCount}</span>}
                </div>
              );
            })}

            <div
              role="checkbox"
              aria-checked={showCompleted}
              tabIndex={0}
              className="nav-item list cal-completed-filter"
              onClick={onToggleShowCompleted}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  onToggleShowCompleted();
                }
              }}
            >
              <span className={`tickbox ${showCompleted ? "checked" : ""}`}>
                {showCompleted && <CheckIcon />}
              </span>
              <span className="grow list-name">Show completed</span>
            </div>

            <button
              type="button"
              className="nav-item"
              onClick={() => setCreatingList(true)}
            >
              <PlusIcon /> Create new list
            </button>
          </div>
        </div>

        {creatingList && (
          <CreateListModal
            onClose={() => setCreatingList(false)}
            onCreate={async (name) => {
              const newId = await addList(name);
              if (!newId) return false;
              onToggleList(newId, true);
              return true;
            }}
          />
        )}
      </aside>
    </>
  );
}
