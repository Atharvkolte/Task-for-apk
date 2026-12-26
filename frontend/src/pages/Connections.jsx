import { useEffect, useState } from "react";
import { useAccount } from "../context/AuthContext.jsx";

function PermissionPicker({ request, selected, onChange, busy }) {
  const { scopes, permissions } = request;
  const readScope = scope => scope === "lists:write" ? "tasks:read" : scope.split(":")[0] + ":read";
  function toggle(scope, checked) {
    const next = new Set(selected);
    if (checked) {
      next.add(readScope(scope));
      next.add(scope);
    } else {
      for (const item of selected) {
        if (scope === item || readScope(item) === scope) next.delete(item);
      }
    }
    onChange(scopes.filter(item => next.has(item)));
  }
  return <fieldset className="permission-picker" disabled={busy}>
    <legend>ChatGPT permissions</legend>
    <label><input type="checkbox" checked={selected.length === scopes.length}
      onChange={event => onChange(event.target.checked ? scopes : [])} />
      Select all listed permissions</label>
    {scopes.map((scope, index) => <label key={scope}>
      <input type="checkbox" checked={selected.includes(scope)}
        onChange={event => toggle(scope, event.target.checked)} />
      {permissions[index]}
    </label>)}
    <small>Editing requires read access. Turning off reading also turns off related changes.</small>
  </fieldset>;
}

export function Consent({ flow }) {
  const { user, openLogin, connections } = useAccount();
  const [request, setRequest] = useState(null);
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRequest(null);
    setSelected([]);
    setError("");
    if (!user) return;
    let current = true;
    connections("/preview", "POST", { flow })
      .then(result => { if (!result.scopes?.length) throw new Error();
        if (current) setRequest(result); })
      .catch(() => { if (current) setError("Cannot open this request. Start a new connection from ChatGPT."); });
    return () => { current = false; };
  }, [connections, flow, user?.id]);

  async function decide(allow) {
    setBusy(true);
    try {
      const result = await connections("/consent", "POST", { flow, allow, scopes: selected });
      const callback = new URL(result.redirect);
      if (callback.origin !== "https://chatgpt.com") throw new Error();
      location.replace(callback.href);
    } catch {
      setError("This request is unavailable. Start again from ChatGPT.");
    }
  }

  return <main className="auth-shell"><section className="auth-card">
    <h1>Connect ChatGPT to Taskly?</h1>
    {user ? <>
      <p>Signed in as <strong>{user.email}</strong></p>
      {request && <>
        <PermissionPicker request={request} selected={selected} onChange={setSelected} busy={busy} />
        <p>Only allow a connection you started. Disconnect anytime in Profile → Connected apps.</p>
        <button className="auth-primary" disabled={busy || !selected.length} onClick={() => decide(true)}>Allow access</button>
        <button className="auth-link" disabled={busy} onClick={() => decide(false)}>Deny access</button>
      </>}
      {!request && !error && <p>Checking permissions…</p>}
    </> : <>
      <p>Sign in to review access to your account. Guest records stay on this device.</p>
      <button className="auth-primary" onClick={openLogin}>Sign in to Taskly</button>
    </>}
    {error && <p role="alert">{error}</p>}
    <a className="auth-link" href="/app/profile">Return to Taskly</a>
  </section></main>;
}

function GrantSettings({ app, save }) {
  const [selected, setSelected] = useState(app.scopes);
  const [busy, setBusy] = useState(false);
  if (!app.scopes) return <ul>{app.permissions.map(item => <li key={item}>{item}</li>)}</ul>;
  return <>
    <PermissionPicker request={app} selected={selected} onChange={setSelected} busy={busy} />
    <p>Reconnect from ChatGPT to add permissions. Disconnect to remove all access.</p>
    <button disabled={busy || !selected.length || selected.length === app.scopes.length}
      onClick={async () => {
        setBusy(true);
        await save(app.id, selected);
        setBusy(false);
      }}>Save reduced access</button>
  </>;
}

export default function ConnectedApps() {
  const { connections } = useAccount();
  const [apps, setApps] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    connections("").then(result => { if (current) setApps(result); })
      .catch(() => { if (current) setError("Reconnect to check connected apps."); });
    return () => { current = false; };
  }, [connections]);

  async function save(id, scopes) {
    try {
      const updated = await connections("/" + id, "PATCH", { scopes });
      setApps(all => all.map(app => app.id === id ? { ...app, ...updated } : app));
      setError("");
    } catch { setError("Could not change access. Reopen Profile to check permissions."); }
  }

  async function disconnect(id) {
    try {
      await connections("/" + id, "DELETE");
      setApps(all => all.filter(item => item.id !== id));
      setError("");
    } catch { setError("Could not confirm disconnection. Reopen Profile to check."); }
  }
  return <section className="account-controls">
    <h2>Connected apps</h2>
    {error && <p role="alert">{error}</p>}
    {apps?.length === 0 && <p>No apps connected.</p>}
    {apps?.map(app => <article key={app.id}>
      <strong>ChatGPT</strong>
      <GrantSettings key={app.scopes?.join()} app={app} save={save} />
      <p>Access expires {new Date(app.expires).toLocaleString()}.</p>
      <button onClick={() => disconnect(app.id)}>Disconnect ChatGPT</button>
    </article>)}
  </section>;
}
