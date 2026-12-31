import EmailAction from "./EmailAction.jsx";
import { useState } from "react";
import "./AuthPage.css";

export default function AuthPage({ busy, notice, clear, submit, guest, retry }) {
  const [forgot, setForgot] = useState(false);
  const [register, setRegister] = useState(false);
  const [visible, setVisible] = useState(false);

  if (forgot) return <EmailAction action="forgot" back={() => setForgot(false)} />;

  function send(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    submit(register ? "register" : "login", {
      email: form.get("email").trim(), password: form.get("password"),
    });
  }

  return <main className="auth-shell">
    <section className="auth-card" aria-labelledby="auth-title">
      <div className="auth-brand"><svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
        <rect width="32" height="32" rx="10" fill="var(--accent)" />
        <path d="M8 16l5 5 11-11" fill="none" stroke="var(--on-accent)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>Taskly</div>
      <h1 id="auth-title">{register ? "Create your account" : "Welcome back"}</h1>
      <p>{register ? "Start a separate workspace. Your guest tasks stay on this device." : "Sign in to open your workspace on this device."}</p>
      {notice && <p role="alert">{notice}</p>}
      {retry && <button className="auth-link" type="button" disabled={busy} onClick={retry}>Retry connection</button>}
      <form onSubmit={send} aria-busy={busy}>
        <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254}/></label>
        <label htmlFor="taskly-password">Password</label>
        <div className="auth-password">
          <input id="taskly-password" name="password" type={visible ? "text" : "password"}
            autoComplete={register ? "new-password" : "current-password"} required minLength={15} maxLength={128}
            aria-describedby="password-help" key={String(register)}/>
          <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button>
        </div>
        <small id="password-help">Use 15 to 128 characters.</small>
        <button type="submit" className="auth-primary" disabled={busy}>{busy ? "Please wait…" : register ? "Create account" : "Sign in"}</button>
      </form>
      <button type="button" className="auth-link" disabled={busy}
        onClick={() => { setRegister(!register); setVisible(false); clear(); }}>
        {register ? "Already registered? Sign in" : "Create an account"}
      </button>
      {!register && <button className="auth-link" type="button" disabled={busy} onClick={() => setForgot(true)}>Forgot password?</button>}
      <div className="auth-divider">or</div>
      <button type="button" className="auth-guest" onClick={guest} disabled={busy}>Continue as guest</button>
      <small>Guest tasks stay on this device. No connection needed.</small>
    </section>
  </main>;
}
