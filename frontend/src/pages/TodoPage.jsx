// Todo page = sidebar + main area. Owns which view/lists are selected
// and whether the full "Create task" panel is open.
import { useState } from "react";
import { TASK_ROUTES, useRouter } from "../router/Router.jsx";
import { todayISO, addDays, iso } from "../utils/date.js";
import Sidebar from "../components/layout/Sidebar.jsx";
import SourceNote from "../components/notes/SourceNote.jsx";
import { TaskDragArea, ListTarget } from "../components/tasks/TaskDragArea.jsx";
import TaskList from "../components/tasks/TaskList.jsx";
import CreateTaskPanel from "../components/tasks/CreateTaskPanel.jsx";
import { useTasks } from "../context/TaskContext.jsx";
import "./TodoPage.css";

export default function TodoPage({
  sidebarOpen,
  isMobile = false,
  onCloseSidebar,
}) {
  const { tasks, lists } = useTasks();
  const { tab, navigate } = useRouter();
  const filter = TASK_ROUTES.find(r => r.id === tab);
  const today = todayISO();
  const defaultDate = tab === "today" ? today : tab === "upcoming" ? iso(addDays(new Date(), 1)) : undefined;
  const [localView, setView] = useState("all"); // "all" | "starred" | "lists"
  const view = filter?.id ?? localView;
  const [selectedLists, setSelectedLists] = useState([]);
  const [creating, setCreating] = useState(false);

  const handleSelectView = (nextView) => {
    const route = TASK_ROUTES.find(r => r.id === nextView);
    navigate(route?.path ?? "/app/tasks");
    setView(route ? "all" : nextView);
    setSelectedLists([]);
  };

  const handleToggleList = (listId, forceSelect = false) => {
    navigate("/app/tasks");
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

  const activeLists = filter ? [] : lists.filter((l) => selectedLists.includes(l.id));
  const isMultiList = view === "lists" && activeLists.length > 1;
  const defaultListId = activeLists[0]?.id || lists[0]?.id || "my-tasks";

  const visible = tasks.filter((t) =>
    view === "completed" ? t.completed :
    view === "today" ? t.dueDate === today :
    view === "upcoming" ? !t.completed && t.dueDate > today :
    view === "all"
      ? true
      : view === "starred"
      ? t.starred
      : selectedLists.includes(t.listId)
  );

  if (view === "upcoming") visible.sort((a,b) => a.dueDate.localeCompare(b.dueDate));

  const title = filter ? filter.label :
    view === "all"
      ? "All tasks"
      : view === "starred"
      ? "Starred"
      : activeLists[0]?.name || "Lists";

  return (
    <TaskDragArea mobile={isMobile}>
      <Sidebar
        isOpen={sidebarOpen}
        isMobile={isMobile}
        onClose={onCloseSidebar}
        view={view}
        selectedLists={filter ? [] : selectedLists}
        onSelectView={handleSelectView}
        onToggleList={handleToggleList}
        onCreate={() => setCreating(true)}
      />

      <main className="main">
        {isMultiList ? (
          <div className="multi-lists-grid">
            {activeLists.map((list) => {
              const listTasks = tasks.filter((t) => t.listId === list.id);
              return (
                <ListTarget key={list.id} listId={list.id} as="section" className="list-card">
                  <div className="list-card-header">
                    <h2>{list.name}</h2>
                    <SourceNote source={"list/" + list.id} title={list.name} icon="📁" label={"Project notes for " + list.name} compact />
                    <span className="list-card-badge">
                      {listTasks.filter((t) => !t.completed).length}
                    </span>
                  </div>
                  <TaskList tasks={listTasks} listId={list.id} />
                </ListTarget>
              );
            })}
          </div>
        ) : (
          <div className="main-inner fade-in" key={`${view}-${defaultListId}`}>
            <h1>{title}</h1>
            <TaskList byDate={view === "upcoming"} completedOnly={view === "completed"} defaultDate={defaultDate} tasks={visible} listId={defaultListId} />
          </div>
        )}
      </main>

      {creating && (
        <CreateTaskPanel
          onClose={() => setCreating(false)}
          defaultDueDate={defaultDate}
          defaultList={defaultListId}
        />
      )}
    </TaskDragArea>
  );
}
