import { useEffect, useState } from "react";
import { useAccount } from "../../context/AuthContext.jsx";
import { useTasks } from "../../context/TaskContext.jsx";
import ConfirmDialog from "../common/ConfirmDialog.jsx";

export default function DeleteTaskDialog({task, onCancel, onDeleted}) {
  const {services: {notesAPI}} = useAccount();
  const {deleteTask} = useTasks();
  const [plan, setPlan] = useState(null);
  const [trash, setTrash] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!!task.notePageId);

  useEffect(() => {
    let active = true;
    setTrash(false);
    setPlan(null);
    if (task.notePageId && notesAPI) {
      setLoading(true);
      notesAPI.deletionPlan(task.id).then(value => {
        if (active) setPlan(value);
      }).catch(() => {
        if (active) setError("Could not check linked pages. Notes will be kept.");
      }).finally(() => { if (active) setLoading(false); });
    } else setLoading(false);
    return () => { active = false; };
  }, [notesAPI, task.id, task.notePageId]);

  async function confirm() {
    if (busy || loading) return;
    setBusy(true);
    const result = await deleteTask(task.id, trash ? plan : null);
    if (result !== null) onDeleted();
    else {
      setBusy(false);
      setTrash(false);
      setError("Could not complete deletion. Close this dialog and check the task again.");
    }
  }

  const count = (plan?.ids.length || 1) - 1;
  const children = count ? " and " + count + (count === 1 ? " subpage" : " subpages") : "";
  return <ConfirmDialog open title="Delete task?"
    message={'Delete “' + (task.title || "this task") + '”?'}
    confirmLabel={trash ? "Delete & move to Trash" : "Delete task"}
    busy={busy || loading} onCancel={busy ? () => {} : onCancel} onConfirm={confirm}>
    {loading && <small role="status">Checking linked notes…</small>}
    {error && <small role="alert">{error}</small>}
    {plan && (plan.shared ?
      <p className="confirm-modal-message">Another task uses “{plan.title}” or a subpage. All linked pages will stay in Notes.</p> :
      <fieldset className="delete-note-choice" disabled={busy}>
        <legend>“{plan.title}”{children}</legend>
        <label><input type="radio" name="note-action" checked={!trash} onChange={() => setTrash(false)}/> Keep in Notes</label>
        <label><input type="radio" name="note-action" checked={trash} onChange={() => setTrash(true)}/> Move to Trash</label>
        <small>You can restore pages from Notes → Trash.</small>
      </fieldset>
    )}
  </ConfirmDialog>;
}
