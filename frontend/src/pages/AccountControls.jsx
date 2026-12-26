import { Capacitor, registerPlugin } from "@capacitor/core";
import { useState } from "react";
import { useAccount } from "../context/AuthContext.jsx";

const exporter = registerPlugin("WorkspaceExport");

export default function AccountControls({ settings }) {
  const { user, services, manage } = useAccount();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState("");
  async function run(fn, message) {
    setBusy(true);
    setNotice("");
    try {
      await fn();
      setNotice(message);
    } catch (e) {
      setNotice(e.status === 403 ? "Check your password and try again." : e.message);
    } finally { setBusy(false); }
  }
  async function backup() {
    const json = JSON.stringify(await services.exportWorkspace());
    if (Capacitor.getPlatform() === "android") return exporter.save({ json });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    link.download = "taskly-workspace.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const patch = settings ? { reminders_enabled: fields.has("alerts") }
      : { display_name: fields.get("name").trim() };
    run(() => manage("", "PATCH", patch), "Saved to your account.");
  }
  if (!user) return null;
  return <fieldset className="account-controls" disabled={busy}>
    <legend>{settings ? "Account reminders" : "Account details"}</legend>
    <form onSubmit={save}>
      {settings ? <label><input type="checkbox" name="alerts" defaultChecked={user.reminders_enabled !== false}/> Enable reminders across devices</label> :
        <label>Display name<input name="name" maxLength={80} defaultValue={user.display_name || ""} autoComplete="nickname"/></label>}
      <button>Save {settings ? "preference" : "profile"}</button>
    </form>
    {!settings && <>
      {user.email_verified ? <p>Email verified</p> : <button onClick={() => run(() => manage("/verify","POST"), "Check your inbox for a verification link.")}>Send verification email</button>}
      <button onClick={() => setConfirm("revoke")}>Sign out everywhere</button>
      {confirm === "revoke" && <>
        <p>Pending edits stay on their original device until you sign in again.</p>
        <button onClick={() => run(() => manage("/revoke","POST"))}>Confirm sign-out on all devices</button>
      </>}
      {services.exportWorkspace && <>
        <button onClick={() => run(backup, "Check your saved file before continuing. Keep this private file safe.")}>Export local workspace</button>
        <button className="danger" onClick={() => setConfirm("delete")}>Delete account</button>
      </>}
      {confirm === "delete" && <form onSubmit={event => {
        event.preventDefault();
        const password = new FormData(event.currentTarget).get("password");
        run(async () => {
          await services.checkDeletion();
          await manage("", "DELETE", { password });
        });
      }}>
        <p>You will lose access on every device. Stored records are retained, including local copies. Guest records stay separate. Export your work and check other devices first. Unsynced edits there cannot be recovered through a new account.</p>
        <label><input type="checkbox" required/> I have checked my other devices.</label>
        <label>Current password<input type="password" name="password" autoComplete="current-password" required/></label>
        <button className="danger">Confirm account deletion</button>
      </form>}
      {confirm && <button onClick={() => setConfirm("")}>Cancel</button>}
    </>}
    {notice && <p role="status">{notice}</p>}
  </fieldset>;
}
