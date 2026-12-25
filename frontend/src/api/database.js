import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";

const sqlite = new SQLiteConnection(CapacitorSQLite);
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
        const connection = await sqlite.createConnection(DB_NAME, false, "no-encryption", 1, false);
        await connection.open();
        await connection.execute(`
          CREATE TABLE IF NOT EXISTS lists (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS habits (id TEXT PRIMARY KEY, data TEXT NOT NULL);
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

  async function replaceAll(table, records) {
    const db = await openDatabase();
    if (!db) { localStorage.setItem(`${prefix}.${table}`, JSON.stringify(records)); return; }
    await db.execute(`DELETE FROM ${table}`);
    for (const record of records) await writeRecord(table, record);
  }
  return { readAll, writeRecord, removeRecord, replaceAll, openDatabase };
}

// Preserve original guest keys and Android database name across upgrades.
export const { readAll, writeRecord, removeRecord, replaceAll } = createStore("taskly", "taskly_local");
