import { useImperativeHandle, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { noteExtensions, readBody, safeUrl, writeBody } from "./noteDocument.js";
import { DragHandle } from "@tiptap/extension-drag-handle-react";
import { Selection } from "@tiptap/pm/state";
import { readAttachment, saveFile } from "./noteFiles.js";
import BlockControls, { deleteBlock } from "./BlockControls.jsx";
import "./NoteEditor.css";

const blocks = [
  ["Text", c => c.clearNodes().setParagraph()],
  ...[1, 2, 3].map(level => ["Heading " + level, c => c.setHeading({level})]),
  ["Bullet list", c => c.toggleBulletList()],
  ["Numbered list", c => c.toggleOrderedList()],
  ["To-do checklist", c => c.toggleTaskList()],
  ["Quote", c => c.toggleBlockquote()],
  ["Code block", c => c.toggleCodeBlock()],
  ["Divider", c => c.setHorizontalRule()],
  ["Toggle section", c => c.setDetails()],
  ["Table", c => c.insertTable({rows:3,cols:3,withHeaderRow:true})],
  ["Callout", c => c.toggleWrap("callout")],
  ["New subpage"],
];
const marks = [
  ["Bold", "B", "bold", "toggleBold"],
  ["Italic", "I", "italic", "toggleItalic"],
  ["Underline", "U", "underline", "toggleUnderline"],
  ["Strikethrough", "S", "strike", "toggleStrike"],
  ["Highlight", "Mark", "highlight", "toggleHighlight"],
  ["Inline code", "<>", "code", "toggleCode"],
];

export default function NoteEditor({editorRef, body, onChange, onSubpage, pages = [], onOpen, tasks = [], addTask, onTask}) {
  const upload = useRef(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState(null);
  const [cursor, setCursor] = useState(0);
  const [limit, setLimit] = useState(false);
  const [link, setLink] = useState(null);
  const last = useRef(body);
  const keyboard = useRef(null);
  const available = useRef(pages);
  available.current = pages;
  const active = useRef(null);

  function detect({editor}) {
    const { $from, empty } = editor.state.selection;
    const text = $from.parent.textBetween(0, $from.parentOffset, "", " ");
    const match = empty && !editor.isActive("codeBlock") && /(?:^|\s)\/([^/]{0,50})$/.exec(text);
    const mention = empty && !editor.isActive("codeBlock") && /(?:^|\s)@([^@\n]{0,80})$/.exec(text);
    if (mention) {
      setMenu({pages:true, query:mention[1], from:$from.pos - mention[1].length - 1, to:$from.pos});
      setCursor(0);
      return;
    }
    setMenu(match ? { query: match[1], from: $from.pos - match[1].length - 1, to: $from.pos } : null);
    setCursor(0);
  }

  const extensions = useMemo(() => noteExtensions(setLimit), []);
  const initial = useRef(null);
  initial.current ??= readBody(body);
  const editor = useEditor({
    extensions,
    content: initial.current,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { role: "textbox", "aria-label": "Page content", "aria-multiline": "true" },
      handlePaste(view, event) {
        if (view.state.selection.$from.parent.type.name === "codeBlock") return false;
        const value = event.clipboardData?.getData("text/plain")?.trim();
        if (!value) return false;
        let url;
        try { url = new URL(value); } catch { return false; }
        if (url.pathname !== "/app/notes" || url.origin !== window.location.origin) return false;
        const page = available.current.find(p => p.id === url.searchParams.get("page"));
        if (!page) return false;
        const ref = view.state.schema.nodes.pageRef.create({id:page.id, label:page.title.trim() || "Untitled"});
        view.dispatch(view.state.tr.replaceSelectionWith(ref).scrollIntoView());
        return true;
      },
      handleKeyDown: (_, event) => keyboard.current?.(event) || false,
    },
    onSelectionUpdate: detect,
    onUpdate(event) {
      last.current = writeBody(event.editor.state.doc);
      onChange(last.current);
      detect(event);
    },
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed || last.current === body) return;
    last.current = body;
    const doc = readBody(body);
    editor.chain().setMeta("external", true).setMeta("addToHistory", false)
      .setContent(doc, {emitUpdate:false})
      .command(({tr}) => { tr.setDocAttribute("cover",doc.attrs?.cover || null); return true; }).run();
    setMenu(null);
  }, [body, editor]);

  useEffect(() => {
    active.current?.scrollIntoView({block:"nearest"});
  }, [cursor, menu]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const byId = new Map(tasks.map(task => [task.id,task]));
    function renderTasks() {
      if (editor.isDestroyed) return;
      for (const button of editor.view.dom.querySelectorAll("[data-task-ref]")) {
        const task = byId.get(button.dataset.taskRef);
        const title = task ? (task.completed ? "✓ " : "☐ ") + task.title : "Task unavailable";
        if (button.textContent !== title) button.textContent = title;
      }
    }
    renderTasks();
    editor.on("update",renderTasks);
    return () => editor.off("update",renderTasks);
  }, [editor, tasks]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const byId = new Map(pages.map(page => [page.id,page]));
    for (const ref of editor.view.dom.querySelectorAll("a[data-page]")) {
      const page = byId.get(ref.dataset.page);
      if (!page) continue;
      const name = (page.icon || "📄") + " " + (page.title.trim() || "Untitled");
      if (ref.textContent !== name) ref.textContent = name;
    }
  },[editor,pages,body]);

  function subpage(chain) {
    const id = onSubpage();
    if (id) chain.insertContent({type:"pageRef", attrs:{id,label:"Untitled"}});
    chain.run();
  }
  useImperativeHandle(editorRef, () => editor ? {subpage:() => subpage(editor.chain())} : null);
  if (!editor || editor.isDestroyed) return null;
  const {from, to, $from} = editor.state.selection;
  const selection = editor.state.doc.textBetween(from,to," ").trim();
  const taskNode = task => ({type:"taskRef", attrs:{id:task.id,label:task.title}});
  async function convert() {
    if (!selection || creating) return;
    setCreating(true);
    const doc = editor.state.doc;
    setError("");
    try {
      const task = await addTask({title:selection});
      if (!task) throw new Error("Task could not be created.");
      if (editor.isDestroyed) return;
      if (editor.state.doc !== doc) return setError("Task created. The selection changed, so the original text was kept.");
      editor.chain().focus().insertContentAt({from,to},taskNode(task)).run();
    } catch (e) { setError(e.message); }
    finally { setCreating(false); }
  }
  async function attach(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    try {
      const attrs = await readAttachment(file);
      if (!editor.isDestroyed) editor.chain().focus().insertContent({type:"attachment",attrs}).run();
    } catch (e) { setError(e.message); }
  }
  function moveBlock(delta) {
    const {doc, tr} = editor.state;
    const i = $from.index(0);
    const target = i + delta;
    if (target < 0 || target >= doc.childCount) return;
    const nodes = [];
    doc.forEach(n => nodes.push(n));
    const start = Math.min(i,target);
    const pos = nodes.slice(0,start).reduce((sum,n) => sum + n.nodeSize,0);
    const end = pos + nodes[i].nodeSize + nodes[target].nodeSize;
    tr.replaceWith(pos,end,[nodes[start+1],nodes[start]]);
    tr.setSelection(Selection.near(tr.doc.resolve(pos + (delta > 0 ? nodes[target].nodeSize : 0))));
    editor.view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
  }
  const target = menu?.pos ?? ($from.depth ? $from.before(1) : from);
  const tableActions = [
    ["Add row","addRowAfter"],["Add column","addColumnAfter"],
    ["Delete row","deleteRow"],["Delete column","deleteColumn"],["Remove table","deleteTable"],
  ].map(([label,cmd]) => [label,c => c[cmd]()]);
  const commands = menu?.pages ? pages.map(p => {
    const label = p.title.trim() || "Untitled";
    return [p.icon + " " + label, chain => chain.insertContent([
      {type:"pageRef", attrs:{id:p.id, label}}, {type:"text", text:" "},
    ]), p.id];
  }) : menu?.tasks ? tasks.map(task => [task.title, c => c.insertContent(taskNode(task)), task.id]) : [
    ...(menu?.pos != null ? [["Delete block", "delete"]] : []),
    ...(editor.isActive("table") ? tableActions : []),
    ...blocks,
    ["Image or attachment", "file"],
    ["Embed task", "tasks"],
    ...(selection && addTask && !creating && selection.length <= 500 &&
        $from.sameParent(editor.state.selection.$to) && !editor.isActive("codeBlock") ? [["Make task", "convert"]] : []),
    ...marks.map(([name,,,cmd]) => [name, c => c[cmd]()]),
    ["Link", "link"], ["Undo", "undo"], ["Redo", "redo"],
    ["Move block up", "up"], ["Move block down", "down"],
    ...(menu?.pos == null ? [["Delete block", "delete"]] : []),
  ];
  const choices = menu ? commands.filter(([name]) =>
    name.toLowerCase().includes(menu.query.toLowerCase())) : [];

  function apply([,action]) {
    if (action === "tasks" && !tasks.length) {
      setError("Create a task first to embed it.");
      setMenu(null);
      return;
    }
    if (action === "tasks") {
      setMenu({...menu,tasks:true,query:""});
      setCursor(0);
      return;
    }
    setMenu(null);
    if (action === "delete") return deleteBlock(editor,target);
    if (action === "convert") return convert();
    let chain = editor.chain().focus();
    if (menu?.from) chain = chain.deleteRange({from:menu.from,to:menu.to});
    if (!action) return subpage(chain);
    if (typeof action === "function") return action(chain).run();
    chain.run();
    setMenu(null);
    if (action === "file") upload.current.click();
    if (action === "link") setLink(editor.getAttributes("link").href || "");
    if (action === "up" || action === "down") moveBlock(action === "up" ? -1 : 1);
    if (action === "undo" || action === "redo") editor.commands[action]();
  }
  keyboard.current = event => {
    if (event.isComposing) return false;
    if (event.key === "Delete" && menu?.pos != null) {
      setMenu(null);
      deleteBlock(editor,target);
      return true;
    }
    if (!menu) return false;
    if (event.key === "Escape") setMenu(null);
    else if (!choices.length) return false;
    else if (event.key === "Enter") apply(choices[cursor] || choices[0]);
    else if (["ArrowUp","ArrowDown"].includes(event.key))
      setCursor((cursor + (event.key === "ArrowUp" ? -1 : 1) + choices.length) % choices.length);
    else return false;
    return true;
  };
  function saveLink(event) {
    event.preventDefault();
    const value = link.trim();
    const href = /^https?:\/\//i.test(value) ? value : "https://" + value;
    if (!safeUrl(href) || (/^[a-z]+:/i.test(value) && !safeUrl(value))) {
      const input = event.currentTarget.querySelector("input");
      input.setCustomValidity("Enter an HTTP or HTTPS address.");
      input.reportValidity();
      return;
    }
    const chain = editor.chain().focus().extendMarkRange("link");
    if (editor.state.selection.empty && !editor.isActive("link"))
      chain.insertContent({type:"text", text:href, marks:[{type:"link", attrs:{href}}]}).run();
    else chain.setLink({href}).run();
    setLink(null);
  }
  const coords = menu?.rect || (menu?.from && editor.view.coordsAtPos(menu.from));
  const viewport = window.visualViewport;
  const top = coords ? Math.max(viewport?.offsetTop || 0,editor.view.dom.closest(".notes")?.getBoundingClientRect().top || 0) : 0;
  const bottom = (viewport?.offsetTop || 0) + (viewport?.height || window.innerHeight);
  const below = coords && (bottom - coords.bottom >= coords.top - top);
  const style = coords ? {
    left: Math.max(8, Math.min(coords.left, window.innerWidth - 250)),
    maxHeight:Math.max(90,Math.min(350,(below ? bottom - coords.bottom : coords.top - top) - 12)),
    ...(below ? {top:coords.bottom + 4} : {bottom:window.innerHeight - coords.top + 4}),
  } : undefined;
  return <div className="note-editor" onClick={event => {
    const task = event.target.closest("[data-task-ref]");
    if (task) {
      if (tasks.some(t => t.id === task.dataset.taskRef)) onTask(task.dataset.taskRef);
      else setError("This task is no longer available.");
    }
    const file = event.target.closest("[data-save-file]");
    if (file) {
      const figures = [...editor.view.dom.querySelectorAll("[data-attachment]")];
      const attachments = [];
      editor.state.doc.descendants(node => { if (node.type.name === "attachment") attachments.push(node.attrs); });
      const attrs = attachments[figures.indexOf(file.closest("figure"))];
      if (attrs) saveFile(attrs.name,attrs.data,true).catch(e => setError(e.message));
    }
    const ref = event.target.closest("a[data-page]");
    if (ref) {
      event.preventDefault();
      onOpen?.(ref.dataset.page);
    }
  }} onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setMenu(null);
  }}>
    <BlockControls editor={editor} menu={menu} onMenu={value => {setMenu(value); setCursor(0);}}/>
    <input hidden type="file" ref={upload} onChange={attach} aria-label="Choose attachment"/>
    {error && <button role="alert" onClick={() => setError("")}>{error} ×</button>}
    {link !== null && <form onSubmit={saveLink}>
      <input autoFocus required aria-label="Web address" placeholder="https://example.com" value={link}
        onChange={e => {e.target.setCustomValidity(""); setLink(e.target.value)}} onKeyDown={e => {if(e.key === "Escape") setLink(null)}}/>
      <button>Apply</button>
      {editor.isActive("link") && <>
        <a href={safeUrl(editor.getAttributes("link").href) ? editor.getAttributes("link").href : undefined} target="_blank" rel="noreferrer">Open</a>
        <button type="button" onClick={() => {editor.chain().focus().extendMarkRange("link").unsetLink().run(); setLink(null)}}>Remove</button>
      </>}
      <button type="button" onClick={() => setLink(null)}>Cancel</button>
    </form>}
    {limit && <small role="alert">Page storage limit reached. Shorten the page or use a subpage.</small>}
    {menu && <div role="group" aria-label="Block commands" className="note-commands" style={style} data-floating={!!coords}
      onMouseDown={e => e.preventDefault()}>
      {!choices.length && <p>{menu.tasks ? "No tasks available" : "No matching commands"}</p>}
      {choices.map((item,i) => <button key={item[2] || item[0]} ref={i === cursor ? active : null}
        data-current={i === cursor} onClick={() => apply(item)} data-delete={item[1] === "delete"}>{item[0]}{item[1] === "delete" && <kbd>Del</kbd>}</button>)}
    </div>}
    {typeof ResizeObserver !== "undefined" && <DragHandle editor={editor}><span title="Drag block">⠿</span></DragHandle>}
    <EditorContent editor={editor} className={editor.isEmpty ? "note-content blank" : "note-content"}/>
  </div>;
}
