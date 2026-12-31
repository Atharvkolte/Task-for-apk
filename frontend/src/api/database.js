import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";

const sqlite = new SQLiteConnection(CapacitorSQLite);
// WebView reloads reset JS while the native plugin can still hold connections.
// Reconcile once before any guest or account database opens in this runtime.
let ready;
function prepareConnections() {
  ready ??= sqlite.checkConnectionsConsistency().catch(error => {
    ready = undefined;
    throw error;
  });
  return ready;
}
const accounts = new Map();

// Bind each async operation to its original owner, even during a workspace switch.
export function accountDatabase(userId) {
  if (typeof userId !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new TypeError("Expected account UUID");
  }
  const key = userId.toLowerCase();
  if (!accounts.has(key)) {
    accounts.set(key, createStore("taskly.account." + key, "taskly_user_" + key.replaceAll("-", "")));
  }
  return accounts.get(key);
}

function createStore(prefix, DB_NAME) {
  let dbPromise;

  async function openDatabase() {
    if (!Capacitor.isNativePlatform()) return null;
    if (!dbPromise) {
      dbPromise = (async () => {
        await prepareConnections();
        const connection = (await sqlite.isConnection(DB_NAME, false)).result
          ? await sqlite.retrieveConnection(DB_NAME, false)
          : await sqlite.createConnection(DB_NAME, false, "no-encryption", 1, false);
        await connection.open();
        await connection.execute(`
          CREATE TABLE IF NOT EXISTS lists (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS habits (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS pages (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE INDEX IF NOT EXISTS entries_habit_date ON entries(id);
        `);
        return connection;
      })().catch((error) => { dbPromise = null; throw error; });
    }
    return dbPromise;
  }

  async function readAll(table) {
    const db = await openDatabase();
    if (!db) {
      try { return JSON.parse(localStorage.getItem(`${prefix}.${table}`) || "[]"); }
      catch { throw new Error("Cannot read saved records. Original data was left intact."); }
    }
    const result = await db.query(`SELECT data FROM ${table}`);
    return (result.values || []).map((row) => JSON.parse(row.data));
  }

  async function writeRecord(table, record) {
    const db = await openDatabase();
    if (!db) {
      const all = await readAll(table);
      const next = all.some((item) => item.id === record.id)
        ? all.map((item) => item.id === record.id ? record : item)
        : [...all, record];
      localStorage.setItem(`${prefix}.${table}`, JSON.stringify(next));
      return;
    }
    await db.run(`INSERT INTO ${table} (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`, [record.id, JSON.stringify(record)]);
  }

  async function removeRecord(table, id) {
    const db = await openDatabase();
    if (!db) {
      localStorage.setItem(`${prefix}.${table}`, JSON.stringify((await readAll(table)).filter((item) => item.id !== id)));
      return;
    }
    await db.run(`DELETE FROM ${table} WHERE id = ?`, [id]);
  }

  // Keep every page in a trash/restore group together, including on guest devices.
  async function saveTaskOrder(positions, updated_at) {
    const db = await openDatabase();
    if (db) {
      await db.executeSet(Array.from(positions, ([id, position]) => ({
        statement: "UPDATE tasks SET data = json_set(data, '$.position', CAST(? AS INTEGER), '$.updated_at', ?) WHERE id = ?",
        values: [position, updated_at, id],
      })), true);
      return;
    }
    const key = prefix + ".tasks";
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    localStorage.setItem(key, JSON.stringify(rows.map(row => positions.has(row.id)
      ? { ...row, position: positions.get(row.id), updated_at } : row)));
  }

  async function commitPageGroup(rows, taskId) {
    const db = await openDatabase();
    if (db) {
      const statements = rows.map(row => ({
        statement: "UPDATE pages SET data = ? WHERE id = ?",
        values: [JSON.stringify(row), row.id],
      }));
      if (taskId) statements.push({statement:"DELETE FROM tasks WHERE id = ?", values:[taskId]});
      if (statements.length) await db.executeSet(statements, true);
      return;
    }
    const key = prefix + ".pages";
    const before = localStorage.getItem(key) || "[]";
    const changes = new Map(rows.map(row => [row.id, row]));
    const next = JSON.parse(before).map(row => changes.get(row.id) || row);
    localStorage.setItem(key, JSON.stringify(next));
    if (taskId) {
      try {
        const tasks = JSON.parse(localStorage.getItem(prefix + ".tasks") || "[]");
        localStorage.setItem(prefix + ".tasks", JSON.stringify(tasks.filter(t => t.id !== taskId)));
      } catch (error) {
        localStorage.setItem(key, before);
        throw error;
      }
    }
  }

  async function replaceAll(table, records) {
    const db = await openDatabase();
    if (!db) { localStorage.setItem(`${prefix}.${table}`, JSON.stringify(records)); return; }
    await db.execute(`DELETE FROM ${table}`);
    for (const record of records) await writeRecord(table, record);
  }
  return { readAll, writeRecord, removeRecord, saveTaskOrder, commitPageGroup, replaceAll, openDatabase };
}

// Preserve original guest keys and Android database name across upgrades.
export const { readAll, writeRecord, removeRecord, saveTaskOrder, commitPageGroup, replaceAll } = createStore("taskly", "taskly_local");
