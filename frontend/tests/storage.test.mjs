import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

test("offline guest and two accounts never share records", async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false }, optimizeDeps: { include: [], noDiscovery: true } });
  t.after(() => vite.close());
  const data = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  }});
  globalThis.fetch = () => assert.fail("unexpected network request");
  const db = await vite.ssrLoadModule("/src/api/database.js");
  const a = db.accountDatabase(crypto.randomUUID());
  const b = db.accountDatabase(crypto.randomUUID());
  assert.throws(() => db.accountDatabase(null));
  for (const table of ["lists","tasks","habits","entries"]) {
    const key = "taskly." + table;
    const guest = [{id:"same", name:"guest"}];
    data.set(key, JSON.stringify(guest));
    assert.deepEqual(await db.readAll(table), guest);
    assert.deepEqual(await a.readAll(table), []);
    await Promise.all([a.writeRecord(table,{id:"same",name:"a"}), b.writeRecord(table,{id:"same",name:"b"})]);
    assert.equal((await a.readAll(table))[0].name,"a");
    await a.removeRecord(table,"same");
    assert.equal((await b.readAll(table))[0].name,"b");
    assert.equal(data.get(key),JSON.stringify(guest));
  }
});
