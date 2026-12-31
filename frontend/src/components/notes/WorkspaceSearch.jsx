import { useEffect, useRef, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { useTasks } from "../../context/TaskContext.jsx";
import { useAccount } from "../../context/AuthContext.jsx";
import { useRouter } from "../../router/Router.jsx";
import { inspectBody } from "../../pages/noteTools.js";
import CalendarTaskModal from "../calendar/CalendarTaskModal.jsx";
import { goToPage } from "./SourceNote.jsx";

export function findMatches(tasks, pages, query) {
  const term = query.toLocaleLowerCase().trim();
  const items = [];
  function match(kind,id,title,text,icon) {
    const at = text.toLocaleLowerCase().indexOf(term);
    const exact = title.toLocaleLowerCase().indexOf(term);
    if (at < 0 && exact < 0) return;
    const start = Math.max(0, at - 30);
    items.push({kind,id,title,icon,snippet:text.slice(start,start + 115),
      score:exact === 0 ? 0 : exact > 0 ? 1 : 2});
  }
  for (const task of tasks) match("Task",task.id,task.title || "Untitled",
    [task.description,...task.subtasks.map(s => s.title)].filter(Boolean).join(" · "),task.completed ? "✓" : "○");
  for (const page of pages) match("Note",page.id,page.title.trim() || "Untitled",page.text,page.icon);
  return items.sort((a,b) => a.score - b.score);
}

export default function WorkspaceSearch() {
  const {tasks} = useTasks();
  const {services} = useAccount();
  const router = useRouter();
  const dialog = useRef(null);
  const input = useRef(null);
  const [pages,setPages] = useState([]);
  const [query,setQuery] = useState("");
  const [message,setMessage] = useState("");
  const [task,setTask] = useState(null);
  const [visible,setVisible] = useState(false);

  async function open() {
    if (document.querySelector("dialog[open], [aria-modal=true]:not(dialog)")) return;
    setPages([]);
    setQuery("");
    setVisible(true);
    dialog.current.showModal();
    input.current.focus();
    if (!services.notesAPI) return;
    setMessage("Loading notes…");
    try {
      const rows = await services.notesAPI.getPages();
      setPages(rows.map(({id,title,icon,body}) => ({id,title,icon,text:inspectBody(body).text})));
      setMessage("");
    } catch { setMessage("Notes could not be loaded. Task search is available."); }
  }

  useEffect(() => {
    function shortcut(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown",shortcut);
    return () => window.removeEventListener("keydown",shortcut);
  }, [services]);

  const matches = useMemo(() => visible ? findMatches(tasks,pages,query) : [], [visible,tasks,pages,query]);
  function choose(item) {
    dialog.current.close();
    if (item.kind === "Task") setTask(item.id);
    else goToPage(router,item.id);
  }
  useEffect(() => { setTask(null); }, [router.tab]);
  return <>
    <button type="button" className="icon-btn" onClick={open} title="Search tasks and notes (Ctrl+K)" aria-label="Search tasks and notes">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
      </svg>
    </button>
    <dialog className="workspace-search" ref={dialog} aria-label="Search tasks and notes"
      onClose={() => {setVisible(false); setPages([]);}}>
      <div>
        <input ref={input} type="search" value={query} placeholder="Search tasks and notes"
          aria-label="Search workspace" onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && matches.length) choose(matches[0]); }}/>
        <button onClick={() => dialog.current.close()} aria-label="Close search">✕</button>
      </div>
      {message && <p role="status">{message}</p>}
      {!message && !matches.length && <p>No results</p>}
      {matches.map(item => <button key={item.kind+item.id} onClick={() => choose(item)}>
        <span>{item.icon}</span><div>{item.title}<small>{item.snippet}</small></div><small>{item.kind}</small>
      </button>)}
    </dialog>
    {task && createPortal(<CalendarTaskModal taskId={task} onClose={() => setTask(null)}/>,document.body)}
  </>;
}
