export const prefix = "taskly:rich:v1\n";

export function documentBody(body) {
  if (!body.startsWith(prefix)) return null;
  try {
    const doc = JSON.parse(body.slice(prefix.length));
    return doc?.type === "doc" && Array.isArray(doc.content) ? doc : null;
  } catch { return null; }
}

function walk(node, visit) {
  visit(node);
  if (Array.isArray(node.content)) node.content.forEach(child => walk(child, visit));
}

export function inspectBody(body) {
  const doc = documentBody(body);
  const links = new Set();
  if (!doc) return {text:body, links};
  const words = [];
  walk(doc, node => {
    if (node.type === "pageRef" && node.attrs?.id) {
      links.add(node.attrs.id);
      words.push(node.attrs.label);
    } else if (node.type === "taskRef") words.push(node.attrs?.label);
    else if (node.type === "attachment") words.push(node.attrs?.name);
    else if (node.type === "text") words.push(node.text);
    else if (node.type !== "hardBreak") words.push(" ");
  });
  return {text:words.join("").replace(/\s+/g, " ").trim(), links};
}

export async function remapLinks(body, map, mapTask = id => id) {
  const doc = documentBody(body);
  if (!doc) return body;
  const refs = [];
  walk(doc, node => { if (["pageRef","taskRef"].includes(node.type) && node.attrs?.id) refs.push(node); });
  if (!refs.length) return body;
  for (const node of refs) node.attrs.id = await (node.type === "taskRef" ? mapTask : map)(node.attrs.id);
  return prefix + JSON.stringify(doc);
}

export function canMove(index, id, parent) {
  const seen = new Set([id]);
  while (parent) {
    if (seen.has(parent)) return false;
    seen.add(parent);
    parent = index.get(parent)?.parent_id;
  }
  return index.has(id);
}

export function orderPages(a, b) {
  return (a.position ?? 0) - (b.position ?? 0) ||
    (a.created_at || "").localeCompare(b.created_at || "") || a.id.localeCompare(b.id);
}
