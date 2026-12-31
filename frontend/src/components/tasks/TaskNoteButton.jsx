import { useRef, useState } from "react";
import { useAccount } from "../../context/AuthContext.jsx";
import { useTasks } from "../../context/TaskContext.jsx";
import { useRouter } from "../../router/Router.jsx";
import { goToPage } from "../notes/SourceNote.jsx";
import "./TaskNoteButton.css";

function pagePath(page, pages) {
  const names = [];
  const seen = new Set();
  while (page && !seen.has(page.id)) {
    seen.add(page.id);
    names.unshift(page.title.trim() || "Untitled");
    page = pages.get(page.parent_id);
  }
  return names.join(" / ");
}

export default function TaskNoteButton({task, expanded = false, onOpen, onChoose}) {
  const {services: {notesAPI}} = useAccount();
  const {refresh} = useTasks();
  const router = useRouter();
  const dialog = useRef(null);
  const [options, setOptions] = useState(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!notesAPI) return null;
  const label = task.notePageId ? "Open note" : "Create or link note";

  function open(id) {
    dialog.current?.close();
    onOpen?.();
    goToPage(router,id);
  }

  async function choose() {
    onChoose?.();
    setBusy(true);
    setQuery("");
    setError("");
    setOptions(null);
    try {
      const pages = new Map((await notesAPI.getPages()).map(p => [p.id, p]));
      if (!dialog.current) return;
      if (pages.has(task.notePageId)) return open(task.notePageId);
      setOptions([...pages.values()].map(page => ({
        id:page.id, icon:page.icon, name:pagePath(page, pages),
      })));
      dialog.current.showModal();
    } catch {
      setError("Could not load your pages. Please try again.");
      dialog.current?.showModal();
    } finally { setBusy(false); }
  }

  async function link(id) {
    setBusy(true);
    setError("");
    try {
      const row = await notesAPI.linkTask(task.id, id);
      await refresh();
      if (dialog.current?.open) open(row.note_page_id);
    } catch (e) {
      setError(e.message || "Could not link this page.");
    } finally { setBusy(false); }
  }

  const matches = options?.filter(p => p.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <button type="button" className={"task-note-btn" + (expanded ? " expanded" : "")}
      data-linked={!!task.notePageId} title={label} aria-label={label} disabled={busy} onClick={choose}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 3h14a2 2 0 0 1 2 2v10l-6 6H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM15 21v-6h6"/>
        <path d={task.notePageId ? "M8 8h8M8 12h5" : "M8 10h7M11.5 6.5v7"}/>
      </svg>
      {expanded ? label : <span>{label}</span>}
    </button>
    <dialog ref={dialog} className="task-note-picker" aria-label="Task note"
      onKeyDown={e => e.stopPropagation()} onClose={() => setOptions(null)}>
      <h3>Task note</h3>
      <p>{task.title}</p>
      {error && <p role="alert">{error}</p>}
      {options && <>
        <button type="button" disabled={busy} onClick={() => link(null)}>＋ Create new page</button>
        {options.length > 0 && <>
          <input aria-label="Search existing pages" placeholder="Search existing pages" value={query}
            onChange={e => setQuery(e.target.value)}/>
          <div className="task-note-results">
            {matches.map(p => <button type="button" key={p.id} disabled={busy} onClick={() => link(p.id)}>
              {p.icon} {p.name}
            </button>)}
            {!matches.length && <p>No matching pages</p>}
          </div>
        </>}
      </>}
      <button type="button" onClick={() => dialog.current.close()}>Cancel</button>
    </dialog>
  </>;
}
