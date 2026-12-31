import { useEffect, useRef, useState } from "react";
import { NodeSelection, Selection } from "@tiptap/pm/state";
import { TableMap, addColumn, addRow } from "@tiptap/pm/tables";

export function growTable(editor, pos, axis, count) {
  const {tr, doc} = editor.state;
  const table = doc.nodeAt(pos);
  if (table?.type.name !== "table") return;
  const map = TableMap.get(table);
  const rect = {map,table,tableStart:pos + 1};
  for (let i = 0; i < count; i++) {
    if (axis === "row") addRow(tr,rect,map.height);
    else addColumn(tr,rect,map.width);
  }
  editor.view.dispatch(tr);
}

function Grow({editor, block, axis}) {
  const drag = useRef(null);
  const [count, preview] = useState(0);
  const row = axis === "row";
  const coordinate = e => row ? e.clientY : e.clientX;
  return <button type="button" className={"grow-table " + axis}
    style={row ? {top:block.bottom,left:block.left,width:block.width} :
      {top:block.top,left:block.left+block.width,height:block.bottom-block.top}}
    aria-label={"Add " + axis} title={"Click or drag to add " + axis + "s"}
    onMouseDown={e => e.preventDefault()}
    onPointerDown={e => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = {start:coordinate(e),count:1};
      preview(1);
    }}
    onPointerMove={e => {
      if (!drag.current) return;
      const length = coordinate(e) - drag.current.start;
      const n = Math.max(0,Math.min(30,1 + Math.floor(length / (row ? 36 : 76))));
      drag.current.count = n;
      preview(n);
    }}
    onPointerCancel={() => {drag.current = null; preview(0);}}
    onPointerUp={() => {
      if (!drag.current) return;
      growTable(editor,block.pos,axis,drag.current.count);
      drag.current = null;
      preview(0);
    }}
    onClick={e => { if (e.detail === 0) growTable(editor,block.pos,axis,1); }}>
      {count > 1 ? "+" + count : "+"}
  </button>;
}

export function deleteBlock(editor, pos) {
  const {doc, tr} = editor.state;
  const node = doc.nodeAt(pos);
  if (!node) return;
  const parent = doc.resolve(pos);
  if (parent.depth && parent.parent.childCount === 1 && /^(taskItem|listItem)$/.test(node.type.name))
    tr.delete(parent.before(),parent.after());
  else tr.delete(pos,pos+node.nodeSize);
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
}

export default function BlockControls({editor, onMenu, menu}) {
  const [block,setBlock] = useState(null);
  const target = useRef(null);
  useEffect(() => {
    if (editor.isDestroyed) return;
    const root = editor.view.dom;
    const container = root.closest(".note-editor");
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    function measure() {
      const el = target.current;
      if (!el || !root.contains(el) || editor.isDestroyed) return setBlock(null);
      const rect = el.getBoundingClientRect();
      const base = container.getBoundingClientRect();
      const pos = editor.view.posAtDOM(el.parentNode,Array.prototype.indexOf.call(el.parentNode.childNodes,el));
      const table = el.matches("table") ? el : el.querySelector("table");
      setBlock({pos,top:rect.top-base.top,bottom:rect.bottom-base.top,
        left:rect.left-base.left,width:rect.width,table:!!table && editor.state.doc.nodeAt(pos)?.type.name==="table"});
    }
    function track(el) {
      if (!el || el === root || !root.contains(el)) return;
      const item = el.closest("li");
      if (item && !item.closest("table")) el = item;
      else while (el.parentElement !== root) el = el.parentElement;
      if (target.current !== el) {
        if (target.current) resize?.unobserve(target.current);
        target.current = el;
        resize?.observe(el);
      }
      measure();
    }
    function hover(e) { track(e.target); }
    function current() {
      if (editor.isDestroyed) return;
      const {from} = editor.state.selection;
      const node = editor.view.domAtPos(from).node;
      track(node === root ? editor.view.nodeDOM(from) : node.nodeType === 1 ? node : node.parentElement);
    }
    root.addEventListener("pointerover",hover);
    root.addEventListener("pointerdown",hover);
    editor.on("selectionUpdate",current);
    editor.on("update",current);
    resize?.observe(root);
    current();
    return () => {
      root.removeEventListener("pointerover",hover);
      root.removeEventListener("pointerdown",hover);
      editor.off("selectionUpdate",current);
      editor.off("update",current);
      resize?.disconnect();
    };
  }, [editor]);

  if (!block) return null;
  function showMenu(e) {
    const {pos} = block;
    const {doc,tr,selection} = editor.state;
    const node = doc.nodeAt(pos);
    if (!node) return;
    if (selection.from <= pos || selection.to >= pos + node.nodeSize) {
      const next = node.isAtom ? NodeSelection.create(doc,pos) : Selection.near(doc.resolve(pos+1));
      editor.view.dispatch(tr.setSelection(next));
    }
    editor.view.focus();
    const rect = e.currentTarget.getBoundingClientRect();
    onMenu({query:"",pos,table:block.table,rect:{left:rect.right-240,top:rect.top,bottom:rect.bottom}});
  }
  return <div className="block-controls" data-open={!!menu}>
    <button className="block-more" type="button" aria-label="Block actions" title="Block actions"
      style={{top:block.top}} onKeyDown={e => {
        if (e.key === "Delete") { e.preventDefault(); deleteBlock(editor,block.pos); }
      }} onMouseDown={e => e.preventDefault()} onClick={showMenu}>•••</button>
    {block.table && <>
      <Grow axis="row" editor={editor} block={block}/>
      <Grow axis="column" editor={editor} block={block}/>
    </>}
  </div>;
}
