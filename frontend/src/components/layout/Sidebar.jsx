import { SidebarPin } from "./SidebarMode.jsx";
import { ListTarget } from "../tasks/TaskDragArea.jsx";
import SourceNote from "../notes/SourceNote.jsx";
import { useState } from "react";
import { useTasks } from "../../context/TaskContext.jsx";
import { TASK_ROUTES } from "../../router/Router.jsx";
import { CalendarIcon, PlusIcon, CheckIcon, CheckCircleIcon, StarIcon, ChevronIcon, TrashIcon } from "../common/Icons.jsx";
import CreateListModal from "../tasks/CreateListModal.jsx";
import ConfirmDialog from "../common/ConfirmDialog.jsx";
import "./Sidebar.css";

export default function Sidebar({
  isOpen,
  isMobile = false,
  onClose,
  view,
  selectedLists,
  onSelectView,
  onToggleList,
  onCreate,
}) {
  const { lists, tasks, addList, deleteList } = useTasks();
  const [open, setOpen] = useState(true);
  const [creatingList, setCreatingList] = useState(false);
  const [listToDelete, setListToDelete] = useState(null);
  const count = (id) => tasks.filter((t) => t.listId === id && !t.completed).length;

  const maybeCloseDrawer = () => {
    if (isMobile && onClose) {
      onClose();
    }
  };

  const handleSelectView = (nextView) => {
    onSelectView(nextView);
    maybeCloseDrawer();
  };

  const handleToggleList = (listId, forceChecked) => {
    onToggleList(listId, forceChecked);
    maybeCloseDrawer();
  };

  const handleCreateList = async (name) => {
    const id = await addList(name);
    if (!id) return false;
    onToggleList(id, true);
    maybeCloseDrawer();
    return true;
  };

  const handleConfirmDelete = () => {
    if (!listToDelete) return;
    if (selectedLists.includes(listToDelete.id)) {
      onToggleList(listToDelete.id);
    }
    deleteList(listToDelete.id);
    setListToDelete(null);
  };

  return (
    <>
      {isMobile && isOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside inert={isOpen ? undefined : ""} className={`sidebar ${isOpen ? "" : "closed"}`}>
        <div className="sidebar-actions">
          <button
            className="create-btn"
            onClick={() => {
              onCreate();
              maybeCloseDrawer();
            }}
          >
            <PlusIcon /> Create
          </button>
          <SidebarPin />
        </div>

        <button
          className={`nav-item ${view === "all" ? "active" : ""}`}
          onClick={() => handleSelectView("all")}
        >
          <CheckCircleIcon /> All tasks
        </button>
        {TASK_ROUTES.map(route => (
          <button key={route.id} className={`nav-item ${view === route.id ? "active" : ""}`}
            aria-current={view === route.id ? "page" : undefined}
            onClick={() => handleSelectView(route.id)}>
            {route.id === "completed" ? <CheckIcon /> : <CalendarIcon />} {route.label}
          </button>
        ))}
        <button
          className={`nav-item ${view === "starred" ? "active" : ""}`}
          onClick={() => handleSelectView("starred")}
        >
          <StarIcon /> Starred
        </button>

        <div className="section-head">
          <span>Lists</span>
          <button
            className={`chev ${open ? "" : "closed"}`}
            onClick={() => setOpen(!open)}
            aria-label="Toggle lists"
          >
            <ChevronIcon />
          </button>
        </div>

        <div className={`lists-collapse ${open ? "open" : ""}`}>
          <div className="lists-inner">
            {lists.map((l) => {
              const checked = view === "lists" && selectedLists.includes(l.id);
              const taskCount = count(l.id);
              const canDelete = lists.length > 1;

              return (
                <ListTarget listId={l.id} disabled={!open || !isOpen}
                  key={l.id}
                  role="checkbox"
                  aria-checked={checked}
                  tabIndex={0}
                  className={`nav-item list ${checked ? "checked" : ""}`}
                  onClick={() => handleToggleList(l.id)}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                      e.preventDefault();
                      handleToggleList(l.id);
                    }
                  }}
                >
                  <span className={`tickbox ${checked ? "checked" : ""}`}>
                    {checked && <CheckIcon />}
                  </span>
                  <span className="grow list-name">{l.name}</span>

                  {taskCount > 0 && <span className="count">{taskCount}</span>}

                  <SourceNote source={"list/" + l.id} title={l.name} icon="📁" label={"Project notes for " + l.name} compact />
                  {canDelete && (
                    <button
                      type="button"
                      className="list-delete-btn"
                      title={`Delete "${l.name}"`}
                      aria-label={`Delete ${l.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setListToDelete(l);
                      }}
                    >
                      <TrashIcon />
                    </button>
                  )}
                </ListTarget>
              );
            })}
            <button className="nav-item" onClick={() => setCreatingList(true)}>
              <PlusIcon /> Create new list
            </button>
          </div>
        </div>

        {creatingList && (
          <CreateListModal
            onClose={() => setCreatingList(false)}
            onCreate={handleCreateList}
          />
        )}

        <ConfirmDialog
          open={Boolean(listToDelete)}
          title="Delete list?"
          message={
            listToDelete
              ? `Are you sure you want to delete "${listToDelete.name}"? All tasks in this list will be permanently deleted. Linked notes will be kept.`
              : ""
          }
          confirmLabel="Delete"
          cancelLabel="Cancel"
          onConfirm={handleConfirmDelete}
          onCancel={() => setListToDelete(null)}
        />
      </aside>
    </>
  );
}