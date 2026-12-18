import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";

const DB_NAME = "taskly_local";
const sqlite = new SQLiteConnection(CapacitorSQLite);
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

export async function readAll(table) {
  const db = await openDatabase();
  if (!db) {
    try { return JSON.parse(localStorage.getItem(`taskly.${table}`) || "[]"); }
    catch { return []; }
  }
  const result = await db.query(`SELECT data FROM ${table}`);
  return (result.values || []).map((row) => JSON.parse(row.data));
}

export async function writeRecord(table, record) {
  const db = await openDatabase();
  if (!db) {
    const all = await readAll(table);
    const next = all.some((item) => item.id === record.id)
      ? all.map((item) => item.id === record.id ? record : item)
      : [...all, record];
    localStorage.setItem(`taskly.${table}`, JSON.stringify(next));
    return;
  }
  await db.run(`INSERT INTO ${table} (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`, [record.id, JSON.stringify(record)]);
}

export async function removeRecord(table, id) {
  const db = await openDatabase();
  if (!db) {
    localStorage.setItem(`taskly.${table}`, JSON.stringify((await readAll(table)).filter((item) => item.id !== id)));
    return;
  }
  await db.run(`DELETE FROM ${table} WHERE id = ?`, [id]);
}

export async function replaceAll(table, records) {
  const db = await openDatabase();
  if (!db) { localStorage.setItem(`taskly.${table}`, JSON.stringify(records)); return; }
  await db.execute(`DELETE FROM ${table}`);
  for (const record of records) await writeRecord(table, record);
}
