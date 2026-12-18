// Todo page = sidebar + main area. Owns which view/lists are selected
// and whether the full "Create task" panel is open.
import { useState } from "react";
import Sidebar from "../components/layout/Sidebar.jsx";
import TaskList from "../components/tasks/TaskList.jsx";
import CreateTaskPanel from "../components/tasks/CreateTaskPanel.jsx";
import { useTasks } from "../context/TaskContext.jsx";
import "./TodoPage.css";

export default function TodoPage({
  sidebarOpen,
  isMobile = false,
  onCloseSidebar,
}) {
  const { tasks, lists, updateTask } = useTasks();
  const [view, setView] = useState("all"); // "all" | "starred" | "lists"
  const [selectedLists, setSelectedLists] = useState([]);
  const [creating, setCreating] = useState(false);
  const [dragOverListId, setDragOverListId] = useState(null);

  const handleSelectView = (nextView) => {
    setView(nextView);
    setSelectedLists([]);
  };

  const handleToggleList = (listId, forceSelect = false) => {
    setView("lists");
    setSelectedLists((prev) => {
      if (forceSelect) return prev.includes(listId) ? prev : [...prev, listId];
      const next = prev.includes(listId)
        ? prev.filter((id) => id !== listId)
        : [...prev, listId];

      // Agar saari lists untick ho jayein toh wapas "All tasks" pe aa jao
      if (next.length === 0) {
        setView("all");
      }
      return next;
    });
  };

  const handleDragOver = (e, listId) => {
    e.preventDefault(); // Required to allow dropping
    e.dataTransfer.dropEffect = "move";
    if (dragOverListId !== listId) {
      setDragOverListId(listId);
    }
  };

  const handleDragLeave = (e, listId) => {
    // Only clear highlight if actually leaving the card (not entering a child element)
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDragOverListId((prev) => (prev === listId ? null : prev));
    }
  };

  const handleDrop = (e, targetListId) => {
    e.preventDefault();
    setDragOverListId(null);

    try {
      const raw = e.dataTransfer.getData("text/plain");
      if (!raw) return;
      const { taskId, fromListId } = JSON.parse(raw);
      if (taskId && fromListId !== targetListId) {
        updateTask(taskId, { listId: targetListId });
      }
    } catch {
      // Ignore non-task drops
    }
  };

  const activeLists = lists.filter((l) => selectedLists.includes(l.id));
  const isMultiList = view === "lists" && activeLists.length > 1;
  const defaultListId = activeLists[0]?.id || lists[0]?.id || "my-tasks";

  const visible = tasks.filter((t) =>
    view === "all"
      ? true
      : view === "starred"
      ? t.starred
      : selectedLists.includes(t.listId)
  );

  const title =
    view === "all"
      ? "All tasks"
      : view === "starred"
      ? "Starred"
      : activeLists[0]?.name || "Lists";

  return (
    <div className="todo-page">
      <Sidebar
        isOpen={sidebarOpen}
        isMobile={isMobile}
        onClose={onCloseSidebar}
        view={view}
        selectedLists={selectedLists}
        onSelectView={handleSelectView}
        onToggleList={handleToggleList}
        onCreate={() => setCreating(true)}
      />

      <main className="main">
        {isMultiList ? (
          <div className="multi-lists-grid">
            {activeLists.map((list) => {
              const listTasks = tasks.filter((t) => t.listId === list.id);
              const isDropTarget = dragOverListId === list.id;
              return (
                <section
                  key={list.id}
                  className={`list-card ${isDropTarget ? "drag-over" : ""}`}
                  onDragOver={(e) => handleDragOver(e, list.id)}
                  onDragLeave={(e) => handleDragLeave(e, list.id)}
                  onDrop={(e) => handleDrop(e, list.id)}
                >
                  <div className="list-card-header">
                    <h2>{list.name}</h2>
                    <span className="list-card-badge">
                      {listTasks.filter((t) => !t.completed).length}
                    </span>
                  </div>
                  <TaskList tasks={listTasks} listId={list.id} />
                </section>
              );
            })}
          </div>
        ) : (
          <div className="main-inner fade-in" key={`${view}-${defaultListId}`}>
            <h1>{title}</h1>
            <TaskList tasks={visible} listId={defaultListId} />
          </div>
        )}
      </main>

      {creating && (
        <CreateTaskPanel
          onClose={() => setCreating(false)}
          defaultList={defaultListId}
        />
      )}
    </div>
  );
}