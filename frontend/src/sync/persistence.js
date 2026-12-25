// Each commit replaces one account snapshot, including its queue, versions and cursor.
// No transaction is held while waiting for a network request.
export async function persistence(owner, legacy) {
  const db = await legacy.openDatabase();
  if (db) {
    await db.execute(
      "CREATE TABLE IF NOT EXISTS sync_state (id INTEGER PRIMARY KEY, data TEXT NOT NULL)",
    );
    return {
      async load() {
        const row = (await db.query("SELECT data FROM sync_state WHERE id=1"))
          .values?.[0];
        return row && JSON.parse(row.data);
      },
      save: (state) =>
        db.run(
          "INSERT INTO sync_state(id,data) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
          [JSON.stringify(state)],
        ),
    };
  }

  const storage = await new Promise((resolve, reject) => {
    const request = indexedDB.open("taskly-offline", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("accounts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  function transaction(mode, run) {
    return new Promise((resolve, reject) => {
      const tx = storage.transaction("accounts", mode);
      const req = run(tx.objectStore("accounts"));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () =>
        reject(tx.error || new Error("Could not save workspace"));
    });
  }
  return {
    load: () => transaction("readonly", (store) => store.get(owner)),
    save: (state) =>
      transaction("readwrite", (store) => {
        const check = store.get(owner);
        check.onsuccess = () => {
          if ((check.result?.generation || 0) !== (state.generation || 0)) {
            store.transaction.abort();
            return;
          }
          state.generation = (state.generation || 0) + 1;
          store.put(state, owner);
        };
        return check;
      }),
  };
}
