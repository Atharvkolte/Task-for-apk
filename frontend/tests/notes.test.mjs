import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { Editor } from "@tiptap/core";
import { readBody, writeBody, noteExtensions, safeUrl } from "../src/pages/noteDocument.js";

const { window } = new JSDOM("<!doctype html>", { url:"https://localhost/app/notes", pretendToBeVisual: true });
Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true, window, document: window.document, Node: window.Node, HTMLElement: window.HTMLElement,
  getComputedStyle: window.getComputedStyle, MutationObserver: window.MutationObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
});

test("legacy notes are literal and rich documents round-trip", t => {
  let limited;
  const editor = new Editor({
    extensions: noteExtensions(value => {limited = value}),
    content: readBody("<b>Notes</b>\n\n  draft"),
  });
  t.after(() => editor.destroy());
  assert.equal(editor.state.doc.firstChild.textContent, "<b>Notes</b>");
  assert.equal(editor.state.doc.childCount, 3);
  for (const command of ["toggleBold","toggleItalic","toggleUnderline","toggleStrike",
    "toggleHighlight","toggleBulletList","toggleOrderedList","toggleTaskList",
    "toggleBlockquote","toggleCodeBlock","setHorizontalRule","setDetails"]) {
    editor.commands.setContent(readBody("Draft"));
    editor.commands.selectAll();
    assert.ok(editor.commands[command](), command);
    const original = editor.getJSON();
    const body = writeBody(editor.state.doc);
    editor.commands.setContent(readBody(body));
    assert.equal(JSON.stringify(editor.getJSON()), JSON.stringify(original), command);
  }
  editor.commands.setContent(readBody("Draft"));
  editor.commands.setHeading({level:2});
  editor.commands.undo();
  editor.commands.redo();
  assert.ok(editor.isActive("heading", {level:2}));
  const before = editor.getJSON();
  editor.commands.insertContent("x".repeat(1000001));
  assert.equal(limited, true);
  assert.deepEqual(editor.getJSON(), before);
  assert.equal(safeUrl("javascript:alert(1)"), false);
  assert.equal(safeUrl("https://example.org"), true);
});


test("slash command menu applies a heading and creates a subpage", async t => {
  const { createServer } = await import("vite");
  const vite = await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}});
  t.after(() => vite.close());
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const {default: NoteEditor} = await vite.ssrLoadModule("/src/pages/NoteEditor.jsx");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  t.after(() => React.act(() => root.unmount()));
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.Range.prototype.getClientRects = () => [];
  window.Range.prototype.getBoundingClientRect = () => new window.DOMRect();
  let opened;
  let page = false;
  let body = "";
  await React.act(async () => root.render(React.createElement(NoteEditor, {
    tasks:[{id:"x",title:"Review",completed:true}], addTask:async ({title}) => ({title,id:"new"}),
    pages:[{id:"abc",title:"Biology",icon:"📄"}], onOpen:id => {opened=id},
    body, onChange: value => {body=value}, onSubpage: () => {page=true},
  })));
  const editor = host.querySelector(".tiptap").editor;
  await React.act(async () => {editor.commands.insertContent("/heading 2")});
  assert.equal(host.querySelector(".note-commands button").textContent, "Heading 2");
  await React.act(async () => {host.querySelector(".note-commands button").click()});
  assert.equal(readBody(body).content[0].attrs.level, 2);
  await React.act(async () => {editor.commands.insertContent("/subpage")});
  await React.act(async () => {host.querySelector(".note-commands button").click()});
  assert.ok(page);
  assert.ok(!body.includes("/subpage"));
  await React.act(async () => {editor.commands.insertContent("See @bio")});
  await React.act(async () => {host.querySelector(".note-commands button").click()});
  assert.ok(body.includes("pageRef"));
  await React.act(async () => {host.querySelector("a[data-page]").click()});
  assert.equal(opened,"abc");
  await React.act(async () => {
    const paste = new window.Event("paste", {bubbles:true, cancelable:true});
    Object.defineProperty(paste,"clipboardData",{value:{getData: type =>
      type === "text/plain" ? "https://localhost/app/notes?page=abc" : ""}});
    host.querySelector(".tiptap").dispatchEvent(paste);
  });
  assert.equal(host.querySelectorAll("a[data-page]").length, 2);
  await React.act(async () => {
    editor.commands.insertContent(" /embed");
  });
  await React.act(async () => {host.querySelector(".note-commands button").click()});
  await React.act(async () => {host.querySelector(".note-commands button").click()});
  assert.equal(host.querySelector("[data-task-ref]").textContent,"✓ Review");
  await React.act(async () => {
    editor.commands.setContent(readBody("Learn algebra"));
    editor.commands.setTextSelection({from:1,to:14});
  });
  await React.act(async () => {host.querySelector(".block-more").click()});
  await React.act(async () => { [...host.querySelectorAll("button")].find(b => b.textContent === "Make task").click(); });
  assert.ok(body.includes("taskRef"));
  assert.ok(body.includes("Learn algebra"));
  assert.equal(host.querySelector(".note-tools,.note-insert"),null);
  await React.act(async () => {
    editor.commands.setContent(readBody("Keep this"));
    editor.commands.insertContentAt(editor.state.doc.content.size, {type:"attachment",
      attrs:{name:"sample.txt",data:"data:text/plain;base64,eA=="}});
    editor.commands.setNodeSelection(editor.state.doc.firstChild.nodeSize);
  });
  await React.act(async () => {host.querySelector(".block-more").click()});
  await React.act(async () => {host.querySelector("[data-delete=true]").click()});
  assert.equal(host.querySelector("figure"),null);
  assert.ok(editor.getText().includes("Keep this"));
  const {growTable} = await vite.ssrLoadModule("/src/pages/BlockControls.jsx");
  await React.act(async () => {
    editor.commands.setContent(readBody(""));
    editor.commands.insertTable({rows:2,cols:2,withHeaderRow:true});
    growTable(editor,0,"row",3);
    growTable(editor,0,"column",2);
  });
  assert.equal(host.querySelectorAll("tr").length,5);
  assert.equal(host.querySelectorAll("th").length,4);
  assert.equal(host.querySelectorAll("td").length,16);
});

test("page references are searchable and remapped on import, and cycles are blocked", async () => {
  const { inspectBody, canMove, prefix } = await import("../src/pages/noteTools.js");
  const { empty, migrate } = await import("../src/sync/records.js");
  const body = prefix + JSON.stringify({type:"doc",content:[{type:"paragraph",content:[
    {type:"text",text:"Look up "},{type:"pageRef",attrs:{id:"child",label:"Biology"}},
  ]}]});
  assert.equal(inspectBody(body).text,"Look up Biology");
  const state = empty();
  await migrate(state,{...empty(),pages:[{id:"root",body},{id:"child",parent_id:"root",body:""}]},"owner",true);
  const [root,child] = state.pages;
  assert.ok(inspectBody(root.body).links.has(child.id));
  const index = new Map(state.pages.map(p => [p.id,p]));
  assert.equal(canMove(index,root.id,child.id),false);
  assert.equal(canMove(index,child.id,null),true);
});

test("covers, tables, callouts, files and templates survive editor saves and Markdown export", async t => {
  const { markdown,readAttachment } = await import("../src/pages/noteFiles.js");
  const {templateBody} = await import("../src/pages/noteExtras.js");
  const doc = readBody(templateBody("Meeting notes"));
  doc.attrs = {cover:"lake"};
  const editor = new Editor({extensions:noteExtensions(() => {}),content:doc});
  t.after(() => editor.destroy());
  assert.equal(editor.state.doc.attrs.cover,"lake");
  assert.ok(editor.commands.toggleWrap("callout"));
  editor.commands.setTextSelection(2);
  assert.ok(editor.commands.insertTable({rows:2,cols:2,withHeaderRow:true}));
  editor.commands.insertContent("Topic");
  editor.commands.insertContentAt(editor.state.doc.content.size,{type:"attachment",attrs:{
    name:"draft.txt",data:"data:text/plain;base64,YQ==",
  }});
  const body = writeBody(editor.state.doc);
  const md = markdown({title:"Review",body});
  assert.match(md,/\[!NOTE\]/);
  assert.match(md,/Topic/);
  assert.match(md,/--- \|/);
  assert.match(md,/Attachment: draft.txt/);
  assert.match(md,/Action items/);
  assert.equal(readBody(body).attrs.cover,"lake");
  await assert.rejects(readAttachment({size:500001,type:"text/plain"}),/500 KB/);
  globalThis.FileReader = window.FileReader;
  const attrs = await readAttachment(new window.File(["a"],"draft.txt",{type:"text/plain"}));
  assert.equal(attrs.data,"data:text/plain;base64,YQ==");
});

test("version history is bounded, deduplicated and scoped by account", async () => {
  globalThis.indexedDB = (await import("fake-indexeddb")).indexedDB;
  const {checkpoint,versions} = await import("../src/pages/noteExtras.js");
  const page = {id:"page",icon:"📄",title:"Draft"};
  for (let i=0; i<12; i++) await checkpoint("one",{...page,body:String(i)});
  await checkpoint("one",{...page,body:"11"});
  const saved = await versions("one","page");
  assert.equal(saved.length,10);
  assert.equal(saved[0].body,"11");
  assert.equal(saved[1].body,"10");
  assert.deepEqual(await versions("two","page"),[]);
});

