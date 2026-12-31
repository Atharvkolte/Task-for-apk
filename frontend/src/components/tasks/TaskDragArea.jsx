import { useState } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, pointerWithin,
  useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useTasks } from "../../context/TaskContext.jsx";

function collisions(args) {
  const { active, droppableContainers, pointerCoordinates } = args;
  const source = active.data.current;
  if (pointerCoordinates) {
    const hits = pointerWithin(args);
    const tray = hits.find(hit => hit.data.droppableContainer.data.current?.tray);
    if (tray) return [tray];
    const destination = hits.find(hit => {
      const listId = hit.data.droppableContainer.data.current?.listId;
      return listId && listId !== source.task.listId;
    });
    if (destination) return [destination];
    if (!hits.some(hit => hit.data.droppableContainer.data.current?.sortable?.containerId === source.sortable.containerId)) return [];
  }
  return closestCenter({ ...args, droppableContainers: droppableContainers.filter(
    item => item.data.current?.sortable?.containerId === source.sortable.containerId
  ) });
}

export function TaskDragArea({ children, mobile }) {
  const { moveTask, updateTask, lists } = useTasks();
  const [dragged, setDragged] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  function finish({ active, over }) {
    setDragged(null);
    if (!over) return;
    const listId = over.data.current?.listId;
    if (listId) updateTask(active.id, { listId });
    else if (active.id !== over.id) moveTask(active.id, over.id);
  }
  return <DndContext sensors={sensors} collisionDetection={collisions}
    onDragStart={({active}) => setDragged(active.data.current.task)}
    onDragCancel={() => setDragged(null)} onDragEnd={finish}>
    <div className="todo-page">{children}</div>
    {mobile && dragged && lists.length > 1 && (
      <div className="task-drop-tray" aria-label="Move to list">
        {lists.filter(list => list.id !== dragged.listId).map(list =>
          <ListTarget key={list.id} listId={list.id} tray className="task-drop-chip">{list.name}</ListTarget>
        )}
      </div>
    )}
    <DragOverlay dropAnimation={null} style={{ pointerEvents: "none" }}>
      {dragged && <div className="task-preview">{dragged.title}</div>}
    </DragOverlay>
  </DndContext>;
}

export function ListTarget({ as: Tag = "div", listId, disabled, tray = false, className, ...props }) {
  const { tasks, updateTask } = useTasks();
  const [hover, setHover] = useState(false);
  const { setNodeRef, isOver } = useDroppable({ id: (tray ? "tray" : Tag) + ":" + listId, data: { listId, tray }, disabled });
  return <Tag {...props} ref={setNodeRef} className={className + (isOver || hover ? " drag-over" : "")}
    onDragOver={e => {
      if (disabled || !e.dataTransfer.types.includes("application/x-taskly-task")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setHover(true);
    }}
    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setHover(false); }}
    onDrop={e => {
      setHover(false);
      const id = e.dataTransfer.getData("application/x-taskly-task");
      const task = tasks.find(t => String(t.id) === id);
      if (!disabled && task && task.listId !== listId) {
        e.preventDefault();
        updateTask(task.id, { listId });
      }
    }} />;
}
