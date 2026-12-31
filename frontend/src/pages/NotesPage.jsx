import { SidebarPin } from "../components/layout/SidebarMode.jsx";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useAccount } from "../context/AuthContext.jsx";
import { useTasks } from "../context/TaskContext.jsx";
import CalendarTaskModal from "../components/calendar/CalendarTaskModal.jsx";
import ConfirmDialog from "../components/common/ConfirmDialog.jsx";
import { forgetVersions, checkpoint, versions, templates, templateBody } from "./noteExtras.js";
import { markdown, printNote, saveFile } from "./noteFiles.js";
import { prefix, documentBody, canMove, inspectBody, orderPages, remapLinks } from "./noteTools.js";
import { TrashIcon } from "../components/common/Icons.jsx";
import NotesSidebar from "./NotesSidebar.jsx";
import "./NotesPage.css";

const NoteEditor = lazy(() => import("./NoteEditor.jsx"));
const label = page => page.title.trim() || "Untitled";
const icons = ["📄", "📚", "💡", "🎯", "🌱", "📝", "💻", "⭐", "🎨", "📌"];

export default function NotesPage({sidebarOpen = true, isMobile = false, setSidebarOpen = () => {}}) {
  const [deleteId, setDeleteId] = useState(null);
  const [purge, setPurge] = useState(null);
  const [purging, setPurging] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const { services, user } = useAccount();
  const owner = user?.id || "guest";
  const [snapshots, setSnapshots] = useState(null);
  const [generation, resetEditor] = useState(0);
  const lastBackup = useRef(new Map());
  const recentKey = "taskly.recent." + (user?.id || "guest");
  const [recent, setRecent] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(recentKey));
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });
  const [query, search] = useState("");
  const [focus, setFocus] = useState(false);
  const [notice, notify] = useState("");
  const menu = useRef(null);
  const cache = useRef(new WeakMap());
  const api = services.notesAPI;
  const [trash, setTrash] = useState([]);
  const [reload, setReload] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const [pages, setPages] = useState(null);
  const {tasks, addTask, refresh: refreshTasks, updateTask} = useTasks();
  const [taskId, showTask] = useState(null);
  const [selected, select] = useState(() => new URLSearchParams(location.search).get("page"));
  const [collapsed, collapse] = useState({});
  function setBrowse(value) {
    if (isMobile || value) setSidebarOpen(value);
  }
  useEffect(() => {
    function followHistory() {
      select(new URLSearchParams(window.location.search).get("page"));
      search("");
      setFocus(false);
    }
    window.addEventListener("popstate", followHistory);
    return () => window.removeEventListener("popstate", followHistory);
  }, []);
  const [status, setStatus] = useState("");
  const title = useRef(null);
  const editorRef = useRef(null);
  const directory = useRef(null);
  const pending = useRef(new Map());
  const writing = useRef(false);
  const revision = useRef(0);

  useEffect(() => {
    if (!api) return;
    let active = true;
    async function refresh() {
      const start = ++revision.current;
      try {
        const [rows, deleted] = await Promise.all([api.getPages(), api.getTrash()]);
        if (active && start === revision.current && !pending.current.size) {
          setPages(rows);
          setTrash(deleted);
        }
      } catch {
        if (active) setStatus("Could not load notes");
      }
    }
    refresh();
    const stop = services.listen?.(refresh);
    return () => { active = false; stop?.(); };
  }, [api, services, reload]);

  // Keep the latest edit per page while a previous device write is in flight.
  async function flush() {
    if (writing.current) return;
    writing.current = true;
    setStatus("Saving…");
    try {
      while (pending.current.size) {
        const [id, page] = pending.current.entries().next().value;
        if (page) await api.savePage(page);
        else { await api.deletePage(id); await refreshTasks(); setTrash(await api.getTrash()); }
        if (pending.current.get(id) === page) pending.current.delete(id);
      }
      setStatus("Saved locally");
    } catch {
      setStatus("Unsaved changes");
    } finally {
      writing.current = false;
    }
  }

  useEffect(() => {
    const closeMenu = event => {
      if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false;
    };
    const escape = event => {
      if (event.key === "Escape" && menu.current?.open) {
        event.preventDefault();
        menu.current.open = false;
        menu.current.querySelector("summary").focus();
      }
    };
    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    function follow(event) {
      select(event.detail);
      setBrowse(false);
      setFocus(false);
      search("");
      showTask(null);
      setReload(value => value + 1);
    }
    window.addEventListener("taskly-open-page", follow);
    return () => window.removeEventListener("taskly-open-page", follow);
  }, []);
  const activeId = pages?.find(p => p.id === selected)?.id;
  useEffect(() => {
    if (sidebarOpen) directory.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({block:"nearest"});
  },[activeId,sidebarOpen]);
  useEffect(() => {
    if (!activeId) return;
    setRecent(old => [activeId, ...old.filter(id => id !== activeId)].slice(0, 8));
  }, [activeId]);
  useEffect(() => {
    try { localStorage.setItem(recentKey, JSON.stringify(recent)); } catch { /* Session only */ }
  }, [recent, recentKey]);
  useEffect(() => {
    if (!focus) return;
    const exit = e => {
      if (e.key === "Escape" && !e.defaultPrevented && !taskId) setFocus(false);
    };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [focus, taskId]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(""), 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!api) return <p>Notes are unavailable in the remote test build.</p>;
  if (!pages) return <p role="status">{status || "Loading notes…"}</p>;
  const groups = new Map();
  for (const page of trash) {
    if (!groups.has(page.trash_id)) groups.set(page.trash_id, []);
    groups.get(page.trash_id).push(page);
  }
  async function restore(group, root) {
    setRestoring(true);
    try {
      await api.restore(group);
      setReload(value => value + 1);
      open(root.id);
      setStatus("Restored");
    } catch { setStatus("Could not restore pages"); }
    finally { setRestoring(false); }
  }
  const ordered = [...pages].sort(orderPages);
  const index = new Map(ordered.map(p => [p.id, p]));
  const allPages = new Map([...pages, ...trash].map(p => [p.id, p]));
  function info(page) {
    if (!cache.current.has(page)) cache.current.set(page, inspectBody(page.body));
    return cache.current.get(page);
  }
  const term = query.trim().toLowerCase();
  const results = term ? ordered.filter(p =>
    (label(p) + " " + info(p).text).toLowerCase().includes(term)) : [];
  const favorites = ordered.filter(p => p.favorite);
  const recentPages = recent.map(id => index.get(id)).filter(Boolean);
  const children = new Map();
  for (const p of ordered) {
    const parent = index.has(p.parent_id) ? p.parent_id : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(p);
  }
  const current = selected ? index.get(selected) : children.get(null)?.[0];
  async function emptyTrash() {
    if (purging) return;
    setPurging(true);
    try {
      await api.emptyTrash(purge);
      const ids = purge.map(row => row.id);
      setRecent(old => old.filter(id => !ids.includes(id)));
      setTrash([]);
      setPurge(null);
      setSnapshots(null);
      if (ids.includes(selected)) {
        select(null);
        window.history.replaceState(null, "", "/app/notes");
      }
      if (typeof indexedDB !== "undefined") await forgetVersions(owner,ids)
        .catch(() => notify("Trash emptied. Could not clear local version history."));
    } catch (error) {
      setConfirmError(error.message);
      setReload(value => value + 1);
    } finally { setPurging(false); }
  }
  const parentId = index.has(current?.parent_id) ? current.parent_id : null;
  const siblings = children.get(parentId) || [];
  const at = siblings.indexOf(current);
  const trail = [];
  for (let p = current; p && !trail.includes(p); p = index.get(p.parent_id))
    trail.unshift(p);

  function open(id) {
    if (menu.current) menu.current.open = false;
    search("");
    const ancestors = {};
    for (let p = index.get(id); p?.parent_id && !(p.parent_id in ancestors); p = index.get(p.parent_id))
      ancestors[p.parent_id] = false;
    collapse(old => ({...old,...ancestors}));
    select(id);
    if (new URLSearchParams(location.search).get("page") !== id)
      window.history.pushState(null, "", "/app/notes?page=" + encodeURIComponent(id));
    setBrowse(false);
  }
  function update(id, page) {
    if (page) page = {...page, updated_at:new Date().toISOString()};
    revision.current++;
    setPages(rows => {
      const next = new Map(rows.map(row => [row.id, row]));
      if (page) next.set(id, page);
      else next.delete(id);
      return [...next.values()];
    });
    pending.current.set(id, page);
    flush();
  }
  function create(parent_id = null, template = "") {
    const id = crypto.randomUUID();
    update(id, { id, parent_id, position: nextPosition(parent_id), title: template, body: template ? templateBody(template) : "", icon: icons[0], created_at: new Date().toISOString() });
    collapse({ ...collapsed, [parent_id]: false });
    open(id);
    requestAnimationFrame(() => title.current?.focus());
    return id;
  }
  function nextPosition(parent) {
    return (children.get(parent)?.at(-1)?.position ?? 0) + 1;
  }
  function move(id, parent, before = null) {
    if (!canMove(allPages, id, parent) || id === before || !index.has(id)) {
      notify("Choose a destination outside this page’s subpages.");
      return;
    }
    const siblings = (children.get(parent) || []).filter(p => p.id !== id);
    const at = siblings.findIndex(p => p.id === before);
    siblings.splice(at < 0 ? siblings.length : at, 0, {...index.get(id), parent_id:parent});
    siblings.forEach((page, i) => {
      if (page.id === id || page.position !== i + 1)
        update(page.id, {...page, position:i + 1});
    });
    collapse({...collapsed, [parent]:false});
    if (menu.current) menu.current.open = false;
    notify("Page moved");
  }
  function drop(event, parent, before) {
    event.preventDefault();
    event.stopPropagation();
    const id = event.dataTransfer.getData("application/x-taskly-page");
    if (id) move(id, parent, before);
  }
  async function duplicate() {
    menu.current.open = false;
    const branch = [current];
    for (const p of branch) branch.push(...(children.get(p.id) || []));
    const ids = new Map(branch.map(p => [p.id, crypto.randomUUID()]));
    const copies = await Promise.all(branch.map(async p => ({
      id: ids.get(p.id), icon:p.icon, created_at:new Date().toISOString(),
      parent_id: p === current ? p.parent_id : ids.get(p.parent_id),
      position: p === current ? nextPosition(p.parent_id) : p.position ?? 0,
      title: p === current ? label(p).slice(0, 293) + " (copy)" : p.title,
      body: await remapLinks(p.body, id => ids.get(id) || id),
    })));
    for (const copy of copies) update(copy.id, copy);
    open(copies[0].id);
  }
  async function copyLink() {
    menu.current.open = false;
    const url = new URL("/app/notes?page=" + encodeURIComponent(current.id), location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      notify(user ? "Private page link copied" : "Link copied · available in this browser’s guest workspace");
    } catch { window.prompt("Copy this page link", url); }
  }
  function shortcut(p) {
    return <button className="note-shortcut" key={p.id} onClick={() => open(p.id)}>
      {p.icon} {label(p)}
    </button>;
  }
  const deleting = index.get(deleteId);
  function remove() {
    setDeleteId(null);
    if (!deleting) return;
    update(deleting.id, null);
    if (deleting.id !== current?.id) return;
    setFocus(false);
    select(deleting.parent_id);
    window.history.replaceState(window.history.state, "", "/app/notes");
    setBrowse(true);
  }
  function tree(parent, depth = 0) {
    return children.get(parent)?.map(p => (
      <div key={p.id}>
        <div className="note-row" draggable
          onDragStart={event => {
            event.dataTransfer.setData("application/x-taskly-page", p.id);
            event.dataTransfer.effectAllowed = "move";
          }}
          onDragOver={event => {
            event.preventDefault();
            event.currentTarget.dataset.drop = event.clientY < event.currentTarget.getBoundingClientRect().top + 10 ? "before" : "inside";
          }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) delete event.currentTarget.dataset.drop; }}
          onDrop={event => {
            const before = event.currentTarget.dataset.drop === "before";
            delete event.currentTarget.dataset.drop;
            drop(event, before ? parent : p.id, before ? p.id : null);
          }}
          data-active={current?.id === p.id} style={{paddingLeft: "min(" + Math.min(depth, 7) * 13 + "px, 20%)"}}>
          <button disabled={!children.has(p.id)} aria-label={"Toggle " + label(p)}
            aria-expanded={!collapsed[p.id]} onClick={() => collapse({...collapsed, [p.id]: !collapsed[p.id]})}>
            {children.has(p.id) ? collapsed[p.id] ? "▸" : "▾" : "·"}
          </button>
          <button className="note-name" onClick={() => open(p.id)}>{p.icon} {label(p)}</button>
          <button aria-label={"Add subpage to " + label(p)} onClick={() => p === current && editorRef.current ? editorRef.current.subpage() : create(p.id)}>＋</button>
          <button className="note-delete" title="Move to Trash" aria-label={"Move " + label(p) + " to Trash"}
            onClick={() => setDeleteId(p.id)}><TrashIcon /></button>
        </div>
        {!collapsed[p.id] && tree(p.id, depth + 1)}
      </div>
    ));
  }
  const cover = current && documentBody(current.body)?.attrs?.cover;
  const edit = patch => {
    if (("body" in patch || "title" in patch || "icon" in patch) && (current.body || current.title) &&
        Date.now() - (lastBackup.current.get(current.id) || 0) >= 300000) {
      lastBackup.current.set(current.id,Date.now());
      checkpoint(owner,current).catch(() => notify("Local history unavailable"));
    }
    update(current.id, {...current, ...patch});
  };
  function changeCover(value) {
    const doc = documentBody(current.body) || {type:"doc",content:current.body.split(/\r?\n/).map(text =>
      text ? {type:"paragraph",content:[{type:"text",text}]} : {type:"paragraph"})};
    doc.attrs = {...doc.attrs,cover:value || null};
    const body = prefix + JSON.stringify(doc);
    if (body.length > 1000000) return notify("Page storage limit reached");
    edit({body});
    resetEditor(g => g + 1);
    menu.current.open = false;
  }
  async function historyAction(save) {
    menu.current.open = false;
    try {
      if (save) await checkpoint(owner,current);
      const rows = await versions(owner,current.id);
      setSnapshots({id:current.id,rows});
    } catch { notify("Local history unavailable"); }
  }
  async function restoreVersion(row) {
    if (!window.confirm("Restore this version? Your current draft will be saved in local history.")) return;
    try {
      await checkpoint(owner,current);
      update(current.id,{...current,title:row.title,body:row.body,icon:row.icon});
      resetEditor(g => g + 1);
      setSnapshots(null);
    } catch { notify("Could not save the current draft. Restore cancelled."); }
  }
  async function exportPage(pdf) {
    menu.current.open = false;
    if (pdf && !document.querySelector(".note-content .tiptap"))
      return notify("Wait for the editor to open before printing.");
    try {
      if (pdf) await printNote(label(current));
      else await saveFile(label(current).slice(0,150) + ".md",markdown(current));
    } catch (e) { notify(e.message); }
  }
  return (
    <>
    <section className="notes" data-focus={focus && !!current} data-drawer={sidebarOpen && !focus}>
      {notice && <div className="note-toast" role="status">{notice}</div>}
      {isMobile && sidebarOpen && !focus && <button className="note-shade" aria-label="Dismiss pages" onClick={() => setSidebarOpen(false)} />}
      <NotesSidebar key={isMobile ? "mobile" : "desktop"} mobile={isMobile}>
        <div className="note-side-head"><h2>Notes</h2><SidebarPin />
          <button aria-label="Close notes sidebar" onClick={() => setSidebarOpen(false)}>«</button>
        </div>
        <button className="note-new" onClick={() => create()}>＋ New page</button>
        <select className="note-template" aria-label="New page from template" value="" onChange={e => create(null,e.target.value)}>
          <option disabled value="">New from template…</option>
          {Object.keys(templates).map(name => <option key={name}>{name}</option>)}
        </select>
        <input className="note-search" type="search" aria-label="Search notes" placeholder="Search titles and content"
          value={query} onChange={e => search(e.target.value)} onKeyDown={e => {
            if (e.key === "Escape") search("");
            if (e.key === "Enter" && results.length) open(results[0].id);
          }}/>
        <div className="note-directory" ref={directory}>
        {term ? <>
          <h3>Results ({results.length})</h3>
          {!results.length && <p>No matching pages</p>}
          {results.map(p => {
            const text = info(p).text;
            const start = Math.max(0, text.toLowerCase().indexOf(term) - 24);
            return <div className="note-result" key={p.id}>{shortcut(p)}
              <small>{start > 0 && "…"}{text.slice(start, start + 85)}</small>
            </div>;
          })}
        </> : <>
          {!!favorites.length && <><h3>Favorites</h3>{favorites.map(shortcut)}</>}
          {!!recentPages.length && <details className="note-recent">
            <summary>Recently opened</summary>{recentPages.map(shortcut)}
          </details>}
          <h3 className="note-root" onDragOver={e => e.preventDefault()} onDrop={e => drop(e, null)}>My pages</h3>
          {tree(null)}
        </>}
        </div>
        <details className="note-trash">
          <summary>Trash ({trash.length})</summary>
          {!trash.length && <p>Trash is empty.</p>}
          {[...groups].map(([group, rows]) => {
            const ids = new Set(rows.map(p => p.id));
            const root = rows.find(p => !ids.has(p.parent_id)) || rows[0];
            return <div key={group}>
              <span>{root.icon} {label(root)}{rows.length > 1 && " (" + rows.length + " pages)"}</span>
              <button disabled={restoring} onClick={() => restore(group, root)}>Restore</button>
            </div>;
          })}
          {!!trash.length && <button className="note-purge" disabled={restoring || purging}
            onClick={() => {setConfirmError(""); setPurge(trash.map(({id,trash_id}) => ({id,trash_id})));}}>Empty Trash</button>}
        </details>
        {!pages.length && <p>Create your first page to start writing.</p>}
      </NotesSidebar>
      <article inert={isMobile && sidebarOpen && !focus ? "" : undefined}>
        <header>
          <button onClick={() => { setFocus(false); setBrowse(true); }}>My pages</button>
          {trail.map(p => <button className="note-crumb" key={p.id} onClick={() => open(p.id)}> / {label(p)}</button>)}
          <small role="status" className={status === "Saved locally" ? "note-saved" : ""}>{status}</small>
          {status === "Unsaved changes" && <button onClick={flush}>Retry</button>}
          {current && <>
            <button className="note-star" aria-label="Favorite page" aria-pressed={!!current.favorite}
              onClick={() => edit({favorite:!current.favorite})}>{current.favorite ? "★" : "☆"}</button>
            <button className="note-expand" aria-label={focus ? "Exit full screen" : "Full screen"}
              onClick={() => {setBrowse(false); setFocus(!focus);}}>
              <span>{focus ? "Exit full screen" : "Full screen"}</span>
              <svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" fill="none" strokeWidth="1.6" aria-hidden="true">
                <path d={focus ? "M2 7h5V2M13 2v5h5M2 13h5v5M13 18v-5h5" : "M2 7V2h5M13 2h5v5M2 13v5h5M13 18h5v-5"}/>
              </svg>
            </button>
            <details ref={menu} className="note-menu" key={current.id}>
              <summary aria-label="Page actions">•••</summary>
              <div>
                <button onClick={copyLink}>Copy page link</button>
                <button onClick={duplicate}>Duplicate with subpages</button>
                <label>Cover
                  <select aria-label="Page cover" value={cover || ""} onChange={e => changeCover(e.target.value)}>
                    <option value="">None</option>
                    <option value="dawn">Dawn</option>
                    <option value="lake">Mountain lake</option>
                    <option value="night">Night sky</option>
                  </select>
                </label>
                <button onClick={() => historyAction(true)}>Save version</button>
                <button onClick={() => historyAction(false)}>Version history</button>
                <button onClick={() => exportPage(false)}>Export Markdown</button>
                <button onClick={() => exportPage(true)}>Print / Save PDF</button>
                <label>Move to
                  <select aria-label="Move to" value={index.has(current.parent_id) ? current.parent_id : ""}
                    onChange={event => move(current.id, event.target.value || null)}>
                    <option value="">My pages</option>
                    {ordered.filter(p => canMove(allPages,current.id,p.id)).map(p =>
                      <option key={p.id} value={p.id}>{p.icon} {label(p)}</option>)}
                  </select>
                </label>
                <div className="note-reorder">
                  <button disabled={at <= 0} onClick={() => move(current.id, parentId, siblings[at-1].id)}>↑ Move up</button>
                  <button disabled={at >= siblings.length-1} onClick={() => move(current.id, parentId, siblings[at+2]?.id)}>↓ Move down</button>
                </div>
                <button onClick={() => { menu.current.open = false; setDeleteId(current.id); }}>Move to Trash</button>
                <small>Created {new Date(current.created_at).toLocaleString()}</small>
                <small>Edited {new Date(current.updated_at || current.created_at).toLocaleString()}</small>
              </div>
            </details>
          </>}
        </header>
        {current ? <div className="note-paper" key={current.id}>
          {cover && <div className="note-cover" data-cover={cover}/>}
          <h1 className="note-print-title">{current.icon} {label(current)}</h1>
          {snapshots?.id === current.id && <div className="note-versions">
            <button onClick={() => setSnapshots(null)}>Close</button>
            <strong>History on this device</strong>
            <p>Up to 10 versions. Automatic snapshots are taken before edits at least five minutes apart.</p>
            {!snapshots.rows.length && <p>No versions yet.</p>}
            {snapshots.rows.map((row,i) => <details key={i}>
              <summary>{new Date(row.time).toLocaleString()} · {label(row)}</summary>
              <p>{inspectBody(row.body).text.slice(0,300)}</p>
              <button onClick={() => restoreVersion(row)}>Restore version</button>
            </details>)}
          </div>}
          <select aria-label="Page icon" value={current.icon} onChange={e => edit({icon:e.target.value})}>
            {icons.map(icon => <option key={icon}>{icon}</option>)}
          </select>
          <input ref={title} aria-label="Page title" placeholder="Untitled" maxLength={300}
            value={current.title} onChange={e => edit({title:e.target.value})}/>
          <div className="note-links">
            {current.source_key && <small className="note-source">
              {({day:"Daily note", habit:"Habit reflection", list:"Project notes", step:"Milestone notes"})[current.source_key.split("/")[0]]}
              {["day","habit"].includes(current.source_key.split("/")[0]) && " · " + current.source_key.split("/").at(-1)}
            </small>}
            {tasks.filter(task => task.notePageId === current.id).map(task =>
              <span className="note-backlink" key={task.id}>
                <button onClick={() => showTask(task.id)}>{task.completed ? "✓" : "○"} Task · {task.title}</button>
                <button aria-label={"Unlink " + task.title} title="Unlink task" onClick={() => updateTask(task.id, {notePageId:null})}>×</button>
              </span>
            )}
            {ordered.filter(p => p !== current && info(p).links.has(current.id)).map(p =>
              <button key={p.id} title="Linked from" onClick={() => open(p.id)}>↩ {label(p)}</button>)}
            {children.get(current.id)?.map(p => <button key={p.id} onClick={() => open(p.id)}>{p.icon} {label(p)}</button>)}
            <button onMouseDown={e => e.preventDefault()} onClick={() => editorRef.current ? editorRef.current.subpage() : create(current.id)}>＋ Subpage</button>
          </div>
          <Suspense fallback={<p>Opening editor…</p>}>
            <NoteEditor editorRef={editorRef} key={generation} tasks={tasks} addTask={addTask} onTask={showTask} pages={ordered.filter(p => p !== current)}
              onOpen={id => index.has(id) ? open(id) : notify("Page unavailable. Check Trash.")}
              body={current.body} onChange={body => edit({body})}
              onSubpage={() => create(current.id)} />
          </Suspense>
        </div> : <div className="note-empty">
          {selected ? <>
            <h2>{trash.some(p => p.id === selected) ? "This page is in Trash" : "Page unavailable"}</h2>
            <p>Check your workspace, sync status and Trash. Guest pages stay in the browser where you created them.</p>
            <button onClick={() => setSidebarOpen(true)}>Browse pages</button>
          </> : <h2>A place for your ideas</h2>}
          <button className="note-new" onClick={() => create()}>＋ Create a page</button>
        </div>}
      </article>
    </section>
    {deleting && <ConfirmDialog open title="Move page to Trash?" confirmLabel="Move to Trash"
      message={'“' + label(deleting) + '” will move to Trash. Subpages stay in My pages. Linked tasks will be unlinked.'}
      onConfirm={remove} onCancel={() => setDeleteId(null)} />}
    {purge && <ConfirmDialog open title="Empty Trash?" confirmLabel="Delete permanently"
      message={"Are you sure you want to permanently delete " + purge.length + (purge.length === 1 ? " page" : " pages") + " and their attachments? This cannot be undone."}
      onConfirm={emptyTrash} onCancel={() => {if (!purging) setPurge(null);}} busy={purging}>
      {confirmError && <p role="alert">{confirmError}</p>}
    </ConfirmDialog>}
    {taskId && <CalendarTaskModal taskId={taskId} fromNote onDeleted={() => { showTask(null); setReload(value => value + 1); setBrowse(true); }} onClose={() => showTask(null)} />}
    </>
  );
}
