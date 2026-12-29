import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

test("task row creates a note, calendar reopens it and backlink opens the task", async t => {
  const {window} = new JSDOM("<main></main>", {url:"https://localhost/app/tasks",pretendToBeVisual:true});
  Object.assign(globalThis, {window, document:window.document, location:window.location,
    localStorage:window.localStorage, IS_REACT_ACT_ENVIRONMENT:true, HTMLElement:window.HTMLElement,
    Node:window.Node, MutationObserver:window.MutationObserver, getComputedStyle:window.getComputedStyle,
    requestAnimationFrame:window.requestAnimationFrame.bind(window), cancelAnimationFrame:window.cancelAnimationFrame.bind(window)});
  window.matchMedia = () => ({matches:false});
  window.HTMLDialogElement.prototype.showModal = function(){ this.open = true; };
  window.HTMLDialogElement.prototype.close = function(){ this.open = false; };
  localStorage.setItem("taskly.workspace","guest");
  localStorage.setItem("taskly.tasks",JSON.stringify([{id:"task",title:"Read chapter",subtasks:[],created_at:new Date().toISOString()}]));
  const vite = await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}});
  t.after(() => vite.close());
  const load = path => vite.ssrLoadModule("/src/"+path+".jsx");
  const {createElement:h, act} = await import("react");
  const {createRoot} = await import("react-dom/client");
  const {AuthProvider} = await load("context/AuthContext");
  const {TaskProvider,useTasks} = await load("context/TaskContext");
  const {RouterProvider,useRouter} = await load("router/Router");
  const {default:TaskItem} = await load("components/tasks/TaskItem");
  const {default:CalendarTaskModal} = await load("components/calendar/CalendarTaskModal");
  const {default:NotesPage} = await load("pages/NotesPage");
  const {default:WorkspaceSearch} = await load("components/notes/WorkspaceSearch");
  const {default:SourceNote} = await load("components/notes/SourceNote");
  let navigate;
  function View(){
    const router = useRouter();
    navigate = router.navigate;
    const [task] = useTasks().tasks;
    if (router.tab === "notes") return h(NotesPage);
    if (router.tab === "streak") return h(SourceNote,{source:"habit/h/2030-02-03",title:"Meditate",seed:"Felt calmer",icon:"🌱",label:"Reflection"});
    if (!task) return null;
    if (router.tab === "calendar") return h(CalendarTaskModal,{taskId:task.id,onClose:()=>{}});
    return h(TaskItem,{task});
  }
  const root = createRoot(document.querySelector("main"));
  t.after(() => act(() => root.unmount()));
  await act(async () => root.render(h(AuthProvider,null,h(RouterProvider,null,h(TaskProvider,null,h(WorkspaceSearch),h(View))))));
  const click = selector => act(async () => document.querySelector(selector).click());
  await click(".task-row .task-note-btn");
  await click("dialog[open] button");
  const url = location.href;
  assert.equal(document.querySelector('[aria-label="Page title"]').value,"Read chapter");
  await click(".note-backlink button");
  assert.ok(document.querySelector(".cal-modal-card"));
  await act(async () => navigate("/app/calendar"));
  await click(".cal-modal-card .task-note-btn");
  assert.equal(location.href,url);
  assert.equal(JSON.parse(localStorage.getItem("taskly.pages")).length,1);
  await act(async () => navigate("/app/tasks"));
  await click(".task-title");
  await click(".details-bar .danger");
  assert.equal(document.querySelectorAll('[role="alertdialog"]').length, 1);
  assert.ok(document.querySelector(".delete-note-choice input").checked);
  await click(".confirm-modal-btn.cancel");
  assert.equal(JSON.parse(localStorage.getItem("taskly.tasks")).length, 1);
  await act(async () => navigate("/app/calendar"));
  await click(".cal-modal-card .danger-btn");
  await click(".delete-note-choice label:last-of-type input");
  await click(".confirm-modal-btn.danger");
  assert.equal(JSON.parse(localStorage.getItem("taskly.tasks")).length, 0);
  assert.ok(JSON.parse(localStorage.getItem("taskly.pages"))[0].trash_id);
  await act(async () => navigate("/app/notes"));
  await click(".note-trash button");
  assert.equal(document.querySelector('[aria-label="Page title"]').value,"Read chapter");
  assert.equal(JSON.parse(localStorage.getItem("taskly.pages"))[0].trash_id, null);
  await click(".note-star");
  assert.ok(JSON.parse(localStorage.getItem("taskly.pages"))[0].favorite);
  await click(".note-links button");
  const childId = new URLSearchParams(location.search).get("page");
  await click(".notes header button:nth-child(2)");
  await click(".note-menu summary");
  await click(".note-menu button:nth-child(2)");
  const rows = JSON.parse(localStorage.getItem("taskly.pages"));
  const copy = rows.find(p => p.title === "Read chapter (copy)");
  assert.equal(rows.length,4);
  assert.ok(rows.some(p => p.parent_id === copy.id && p.id !== childId));
  assert.equal(document.querySelector('select[aria-label="Move to"]').value, "");
  await act(async () => {
    const select = document.querySelector('select[aria-label="Move to"]');
    select.value = childId;
    select.dispatchEvent(new window.Event("change", {bubbles:true}));
  });
  assert.equal(JSON.parse(localStorage.getItem("taskly.pages")).find(p => p.id === copy.id).parent_id,childId);
  await act(async () => {
    const search = document.querySelector(".note-search");
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(search,"COPY");
    search.dispatchEvent(new window.Event("input", {bubbles:true}));
  });
  assert.equal(document.querySelectorAll(".note-result").length,1);
  await act(async () => navigate("/app/habits"));
  async function openReflection() {
    await click(".source-note");
    for (let attempt=0; attempt<50 && location.pathname !== "/app/notes"; attempt++)
      await act(async () => { await new Promise(resolve => setTimeout(resolve,10)); });
    assert.equal(location.pathname,"/app/notes");
  }
  await openReflection();
  assert.equal(document.querySelector('[aria-label="Page title"]').value,"Meditate");
  const reflection = location.href;
  await act(async () => navigate("/app/habits"));
  await openReflection();
  assert.equal(location.href,reflection);
  assert.equal(JSON.parse(localStorage.getItem("taskly.pages")).length,5);
  await click(".note-name");
  assert.notEqual(location.href,reflection);
  await click('[aria-label="Search tasks and notes"]');
  await act(async () => {
    const input = document.querySelector(".workspace-search input");
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(input,"calmer");
    input.dispatchEvent(new window.Event("input",{bubbles:true}));
  });
  assert.equal(document.querySelectorAll(".workspace-search > button").length,1);
  await click(".workspace-search > button");
  assert.equal(location.href,reflection);
  assert.equal(document.querySelector('[aria-label="Page title"]').value,"Meditate");
});
