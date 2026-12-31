import { useState } from "react";
import { authApi } from "../api/client.js";

const titles = { forgot: "Recover your account", reset: "Choose a new password", verify: "Verify your email" };
const success = {
  forgot: "If an account exists, check your email for a link. It expires in 30 minutes.",
  reset: "Password updated. Sign in again on each device.",
  verify: "Email verified. You can return to Taskly.",
};

export default function EmailAction({ action, token, back }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await authApi.emailAction(action, { ...body, token });
      setDone(true);
    } catch (e) {
      setError(e.status === 400 ? "This link is invalid, expired or already used." : e.status ? e.message : "Connection failed. Try again.");
    } finally { setBusy(false); }
  }
  return <main className="auth-shell">
    <section className="auth-card">
      <h1>{titles[action]}</h1>
      {done ? <p role="status">{success[action]}</p> :
        <form onSubmit={submit}>
          {action === "forgot" && <label>Email address<input required type="email" name="email" autoComplete="email" maxLength={254}/></label>}
          {action === "reset" && <label>New password (15–128 characters)<input required type="password" name="password" autoComplete="new-password" minLength={15} maxLength={128}/></label>}
          {error && <p role="alert">{error}</p>}
          <button className="auth-primary" disabled={busy}>{action === "forgot" ? "Send recovery link" : action === "reset" ? "Reset password" : "Confirm email"}</button>
        </form>}
      <button className="auth-link" disabled={busy} onClick={back || (() => location.replace("/app/tasks"))}>Return to Taskly</button>
    </section>
  </main>;
}
