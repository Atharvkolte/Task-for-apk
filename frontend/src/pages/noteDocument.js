import { TableKit } from "@tiptap/extension-table";
import { Extension, Node } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";

import { prefix } from "./noteTools.js";
export function readBody(body) {
  if (body.startsWith(prefix)) {
    try {
      const doc = JSON.parse(body.slice(prefix.length));
      if (doc?.type === "doc" && Array.isArray(doc.content)) return doc;
    } catch { /* A plain note can also start with the marker. */ }
  }
  return {
    type: "doc",
    content: body.split(/\r?\n/).map(text => text
      ? { type: "paragraph", content: [{ type: "text", text }] }
      : { type: "paragraph" }),
  };
}

export const writeBody = doc => prefix + JSON.stringify(doc.toJSON());
export function safeUrl(value) {
  try {
    return /^https?:\/\//i.test(value) && Boolean(new URL(value).hostname);
  } catch { return false; }
}

export function noteExtensions(onLimit) {
  return [
    TableKit.configure({table:{resizable:false}}),
    Extension.create({
      name:"pageCover",
      addGlobalAttributes() {
        return [{types:["doc"], attributes:{cover:{default:null}}}];
      },
    }),
    Node.create({
      name:"callout", group:"block", content:"block+", defining:true,
      parseHTML() { return [{tag:"div[data-callout]"}]; },
      renderHTML() { return ["div", {"data-callout":"true"}, 0]; },
    }),
    Node.create({
      name:"taskRef", group:"inline", inline:true, atom:true,
      addAttributes() { return {id:{default:""},label:{default:"Task"}}; },
      renderHTML({node}) {
        return ["button", {type:"button", "data-task-ref":node.attrs.id}, "☐ " + node.attrs.label];
      },
      renderText({node}) { return node.attrs.label; },
    }),
    Node.create({
      name:"attachment", group:"block", atom:true, draggable:true,
      addAttributes() { return {name:{default:"File"}, data:{default:""}}; },
      renderHTML({node}) {
        const {name,data} = node.attrs;
        const content = ["figure", {"data-attachment":"true"}];
        if (/^data:image\/(png|webp|jpeg|gif);base64,/.test(data))
          content.push(["img",{src:data,alt:name}]);
        content.push(["button",{type:"button","data-save-file":"true"}, "↓ " + name]);
        return content;
      },
      renderText({node}) { return node.attrs.name; },
    }),
    Node.create({
      name: "pageRef", inline: true, group: "inline", atom: true,
      addAttributes() { return {id: {default: ""}, label: {default: "Untitled"}}; },
      renderHTML({node}) {
        const {id, label} = node.attrs;
        return ["a", {"data-page": id, href: "/app/notes?page=" + encodeURIComponent(id)}, "@" + label];
      },
      renderText({node}) { return "@" + node.attrs.label; },
    }),
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, isAllowedUri: safeUrl, defaultProtocol: "https" },
    }),
    Highlight, TaskList, TaskItem.configure({ nested: true }),
    Details.configure({ persist: true }), DetailsSummary, DetailsContent,
    Extension.create({
      name: "noteSize",
      addProseMirrorPlugins() {
        return [new Plugin({
          filterTransaction(tr) {
            if (!tr.docChanged || tr.getMeta("external")) return true;
            const size = writeBody(tr.doc).length;
            const fits = size <= 1000000;
            onLimit(!fits);
            return fits;
          },
        })];
      },
    }),
  ];
}
