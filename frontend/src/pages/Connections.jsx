import { useEffect, useState } from "react";
import { useAccount } from "../context/AuthContext.jsx";

export function Consent({ flow }) {
  const { user, openLogin, connections } = useAccount();
  const [permissions, setPermissions] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    let current = true;
    connections("/preview", "POST", { flow })
      .then(result => { if (current) setPermissions(result.permissions); })
      .catch(() => { if (current) setError("Cannot open this request. Start a new connection from ChatGPT."); });
    return () => { current = false; };
  }, [connections, flow, user?.id]);

  async function decide(allow) {
    setBusy(true);
    try {
      const result = await connections("/consent", "POST", { flow, allow });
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
      {permissions.length > 0 && <>
        <p>ChatGPT is requesting permission to</p>
        <ul>{permissions.map(item => <li key={item}>{item}</li>)}</ul>
        <p>Only allow a connection you started. Disconnect anytime in Profile → Connected apps.</p>
        <button className="auth-primary" disabled={busy} onClick={() => decide(true)}>Allow access</button>
        <button className="auth-link" disabled={busy} onClick={() => decide(false)}>Deny access</button>
      </>}
      {!permissions.length && !error && <p>Checking permissions…</p>}
    </> : <>
      <p>Sign in to review access to your account. Guest records stay on this device.</p>
      <button className="auth-primary" onClick={openLogin}>Sign in to Taskly</button>
    </>}
    {error && <p role="alert">{error}</p>}
    <a className="auth-link" href="/app/profile">Return to Taskly</a>
  </section></main>;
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
      <ul>{app.permissions.map(item => <li key={item}>{item}</li>)}</ul>
      <p>Access expires {new Date(app.expires).toLocaleString()}.</p>
      <button onClick={() => disconnect(app.id)}>Disconnect ChatGPT</button>
    </article>)}
  </section>;
}
