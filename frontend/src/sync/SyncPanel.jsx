import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAccount } from "../context/AuthContext.jsx";
import "./sync.css";

export default function SyncPanel() {
  const { services, user } = useAccount();
  return services.sync ? (
    <Controls engine={services} email={user.email} />
  ) : null;
}

function Controls({ engine, email }) {
  const state = useSyncExternalStore(engine.subscribe, engine.status);
  const conflicts = Object.entries(state.conflicts);
  const dialog = useRef(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (state.preview && !dialog.current.open) dialog.current.showModal();
  }, [state.preview]);
  async function run(action) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    const copies = await engine.exportCopies();
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(copies, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "taskly-recovery.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return (
    <>
      <div className="sync-bar">
        <button
          onClick={() => dialog.current.showModal()}
          aria-label="Sync details"
        >
          {conflicts.length
            ? conflicts.length + " conflicts to review"
            : state.message}
          {state.pending > 0 && " · " + state.pending + " pending"}
        </button>
        <button onClick={engine.sync}>Sync now</button>
      </div>
      <dialog ref={dialog} className="sync-dialog" aria-label="Workspace sync">
        <button className="sync-close" onClick={() => dialog.current.close()}>
          Close
        </button>
        <h2>Workspace sync</h2>
        <p>{email}</p>
        <p role="status">
          {state.message} · {state.pending} pending
        </p>
        {error && <p role="alert">{error}</p>}
        <fieldset disabled={busy}>
          {state.preview ? (
            <>
              <h3>Copy guest records to this account?</h3>
              <p>
                {Object.entries(state.preview)
                  .map(([name, n]) => n + " " + name)
                  .join(" · ")}
              </p>
              <p>
                Copies will sync to this account. The originals stay in guest
                mode on this device.
              </p>
              <button onClick={() => run(() => engine.importGuest(false))}>
                Import copies
              </button>
              <button onClick={() => run(() => engine.importGuest(true))}>
                Skip
              </button>
            </>
          ) : (
            !state.imported && (
              <button onClick={() => run(engine.inspect)}>
                Preview guest import
              </button>
            )
          )}
          {state.imported && <p>Guest records copied. Originals retained.</p>}
          {conflicts.map(([key, c]) => (
            <article key={key}>
              <h3>
                {c.entity} · {c.reason}
              </h3>
              <strong>On this device</strong>
              <pre>{JSON.stringify(c.local, null, 2) || "Deleted"}</pre>
              <strong>On the server</strong>
              <pre>
                {c.remote === undefined
                  ? "Waiting for server…"
                  : c.remote
                    ? JSON.stringify(c.remote, null, 2)
                    : "Deleted or unavailable"}
              </pre>
              {c.remote && c.reason === "conflict" && (
                <button onClick={() => run(() => engine.resolve(key, true))}>
                  Keep my edit
                </button>
              )}
              {c.remote !== undefined && c.reason !== "children" && (
                <button onClick={() => run(() => engine.resolve(key, false))}>
                  Use server state
                </button>
              )}
              {c.remote !== undefined && c.reason === "children" && (
                <button onClick={() => run(() => engine.resolve(key, false))}>
                  Keep parent and review children
                </button>
              )}
              <p>
                Both versions are saved in recovery copies. Deleted items cannot
                be restored by a stale edit.
              </p>
            </article>
          ))}
          {(state.imported || state.archived > 0 || conflicts.length > 0) && (
            <button onClick={() => run(download)}>
              Download recovery copies
            </button>
          )}
        </fieldset>
      </dialog>
    </>
  );
}
