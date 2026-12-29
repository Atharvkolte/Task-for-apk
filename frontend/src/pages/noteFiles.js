import { Capacitor, registerPlugin } from "@capacitor/core";
import { documentBody } from "./noteTools.js";

export const exporter = registerPlugin("WorkspaceExport");
const clean = name => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0,180) || "Note";

export async function saveFile(name, value, binary = false) {
  name = clean(name);
  const type = binary ? "application/octet-stream" : "text/markdown";
  const json = binary ? value.split(",")[1] : value;
  if (Capacitor.isNativePlatform()) return exporter.save({name,type,json,binary});
  const data = binary ? Uint8Array.from(atob(json), c => c.charCodeAt(0)) : json;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], {type}));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function printNote(name) {
  if (Capacitor.isNativePlatform()) return exporter.printNote({name:clean(name)});
  window.print();
}

export async function readAttachment(file) {
  if (file.size > 500000) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 20000000)
      throw new Error("Choose a file under 500 KB or a photo up to 20 MB.");
    const image = await createImageBitmap(file);
    try {
      const canvas = document.createElement("canvas");
      for (const width of [1600,1200,900,640]) {
        const ratio = Math.min(1, width / Math.max(image.width,image.height));
        canvas.width = Math.max(1,Math.round(image.width * ratio));
        canvas.height = Math.max(1,Math.round(image.height * ratio));
        canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
        const data = canvas.toDataURL("image/webp",0.8);
        if (data.length < 660000) return {data, name:file.name.replace(/\.[^.]+$/, "") + ".webp"};
      }
      throw new Error("Image too large. Try a smaller photo.");
    } finally { image.close(); }
  }
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({name:file.name,data:reader.result});
    reader.onerror = () => reject(new Error("Could not read this file."));
    reader.readAsDataURL(file);
  });
}

const tick = String.fromCharCode(96);
const escape = text => String(text).replace(/([\\*_[\]<>|])/g, "\\$1");
function md(node, index = 0) {
  const {type, attrs = {}, content = []} = node;
  const inner = content.map(md).join("");
  switch (type) {
    case "text": {
      let text = escape(node.text);
      for (const mark of node.marks || []) {
        const tag = {bold:"**", italic:"*", strike:"~~", code:tick, highlight:"=="}[mark.type];
        if (tag) text = tag + text + tag;
        if (mark.type === "underline") text = "<u>" + text + "</u>";
        if (mark.type === "link" && /^https?:\/\//i.test(mark.attrs.href))
          text = "[" + text + "](<" + encodeURI(mark.attrs.href) + ">)";
      }
      return text;
    }
    case "paragraph": return inner + "\n\n";
    case "heading": return "#".repeat(attrs.level) + " " + inner + "\n\n";
    case "hardBreak": return "  \n";
    case "horizontalRule": return "---\n\n";
    case "codeBlock": {
      const code = content.map(n => n.text).join("");
      let fence = tick.repeat(3);
      while (code.includes(fence)) fence += tick;
      return fence + "\n" + code + "\n" + fence + "\n\n";
    }
    case "blockquote": case "callout":
      return (type === "callout" ? "> [!NOTE]\n" : "") + inner.trim().replace(/^/gm,"> ") + "\n\n";
    case "bulletList": case "orderedList": case "taskList":
      return content.map((item,i) => {
        const marker = type === "orderedList" ? (i + (attrs.start || 1)) + ". " :
          type === "taskList" ? (item.attrs.checked ? "- [x] " : "- [ ] ") : "- ";
        return marker + md(item).trim().replace(/\n/g,"\n    ");
      }).join("\n") + "\n\n";
    case "detailsSummary": return "**" + inner + "**\n\n";
    case "table": return inner + "\n";
    case "tableRow":
      return "| " + content.map(cell => md(cell).trim().replace(/\n/g," ")).join(" | ") + " |\n" +
        (index === 0 ? "|" + " --- |".repeat(content.length) + "\n" : "");
    case "attachment": return (/^data:image\/(png|jpeg|webp|gif);base64,/.test(attrs.data)
      ? "![" + escape(attrs.name) + "](" + attrs.data + ")" : "Attachment: " + escape(attrs.name)) + "\n\n";
    case "pageRef": return "[" + escape(attrs.label) + "](/app/notes?page=" + encodeURIComponent(attrs.id) + ")";
    case "taskRef": return "☐ " + escape(attrs.label);
    default: return inner;
  }
}

export function markdown(page) {
  const doc = documentBody(page.body);
  return "# " + escape(page.title || "Untitled") + "\n\n" + (doc ? md(doc) : escape(page.body));
}
