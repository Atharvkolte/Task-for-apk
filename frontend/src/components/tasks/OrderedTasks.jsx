import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTasks } from "../../context/TaskContext.jsx";
import TaskItem from "./TaskItem.jsx";

function Row({ task, move, enabled }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } =
    useSortable({ id: task.id, data: { task }, disabled: !enabled });
  const handle = enabled && (
    <button type="button" className="task-grip" ref={setActivatorNodeRef}
      {...attributes} {...listeners} aria-label={"Reorder " + task.title}
      title="Drag to reorder or move to another list. Space and arrow keys to reorder."
      onMouseDown={e => e.preventDefault()} onClick={e => e.stopPropagation()} onDragStart={e => e.preventDefault()}>
      <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true">
        <path d="M3 3h.01M9 3h.01M3 9h.01M9 9h.01M3 15h.01M9 15h.01" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
      </svg>
    </button>
  );
  return <div ref={setNodeRef} className={isDragging ? "task-lifted" : undefined}
    style={{ transform: CSS.Translate.toString(transform), transition }}
    onDragOver={e => { if (enabled) e.preventDefault(); }}
    onDrop={e => {
      // Keep native desktop row drags to other lists bubbling to the list card.
      if (!enabled) return;
      try {
        const { taskId } = JSON.parse(e.dataTransfer.getData("text/plain"));
        if (taskId) move(taskId, task.id);
      } catch { /* External drop */ }
    }}>
    <TaskItem task={task} handle={handle} />
  </div>;
}

export default function OrderedTasks({ rows }) {
  const { moveTask, lists } = useTasks();
  function move(id, target) {
    if (id !== target && rows.some(row => row.id === id)) moveTask(id, target);
  }
  return <SortableContext items={rows} strategy={verticalListSortingStrategy}>
    {rows.map(task => <Row key={task.id} task={task} move={move} enabled={rows.length > 1 || lists.length > 1} />)}
  </SortableContext>;
}
