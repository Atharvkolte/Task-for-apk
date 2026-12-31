import { get, update, delMany } from "idb-keyval";
import { prefix } from "./noteTools.js";

export const templates = {
  "Meeting notes":["Agenda","Decisions","Action items"],
  "Study notes":["Key ideas","Examples","Questions to revisit"],
  "Daily plan":["Top priorities","Schedule","Reflection"],
  "Project brief":["Goal","Milestones","Next steps"],
};
export function templateBody(name) {
  return prefix + JSON.stringify({type:"doc",content:templates[name].flatMap(text => [
    {type:"heading",attrs:{level:2},content:[{type:"text",text}]},
    ["Action items","Top priorities","Next steps"].includes(text)
      ? {type:"taskList",content:[{type:"taskItem",attrs:{checked:false},content:[{type:"paragraph"}]}]}
      : {type:"paragraph"},
  ])});
}

const key = (owner,id) => "taskly.history." + owner + "." + id;
export const forgetVersions = (owner,ids) => delMany(ids.map(id => key(owner,id)));
export const versions = (owner,id) => get(key(owner,id)).then(rows => rows || []);
export async function checkpoint(owner,page) {
  const {title,icon,body} = page;
  return update(key(owner,page.id), (rows = []) => {
    const last = rows[0];
    if (last && last.body === body && last.icon === icon && last.title === title) return rows;
    return [{title,icon,body,time:Date.now()}, ...rows].slice(0,10);
  });
}
