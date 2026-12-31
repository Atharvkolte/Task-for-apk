import { useState } from "react";
import { useRouter } from "../../router/Router.jsx";
import { useAccount } from "../../context/AuthContext.jsx";
import { mappedId } from "../../sync/records.js";
import "./integration.css";

export function goToPage(router, id) {
  const path = "/app/notes?page=" + encodeURIComponent(id);
  if (router.tab === "notes") {
    window.history.replaceState(window.history.state, "", path);
    window.dispatchEvent(new window.CustomEvent("taskly-open-page", {detail:id}));
  } else router.navigate(path);
}

export default function SourceNote({source, title, icon, label, compact, seed = ""}) {
  const {services, user} = useAccount();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!services.notesAPI) return null;

  async function open(event) {
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const owner = user?.id || "guest";
      const id = await mappedId(owner,"source-page",source);
      const page = await services.notesAPI.sourcePage(source,id,title,icon,seed);
      goToPage(router,page);
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  return <>
    <button className={"source-note" + (compact ? " compact" : "")} type="button"
      aria-label={label} title={label} disabled={busy} onClick={open} onKeyDown={e => e.stopPropagation()}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M4 3h16v12l-5 6H4zM15 21v-6h5M8 8h8M8 12h5"/>
      </svg>
      {!compact && label}
    </button>
    {error && <small role="alert">Could not open notes. Try again.</small>}
  </>;
}
