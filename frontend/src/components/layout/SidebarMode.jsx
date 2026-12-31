import { createContext, useContext, useEffect, useRef } from "react";
import "./SidebarMode.css";

const Mode = createContext(null);

export function SidebarPin() {
  const mode = useContext(Mode);
  if (!mode) return null;
  const { floating, mobile, toggle } = mode;
  const label = !floating ? "Float sidebar" : mobile ? "Use full-height sidebar" : "Pin sidebar";
  return <button className="sidebar-pin" type="button" aria-label={label} title={label}
    onClick={toggle}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      {floating ? <path d="M10 4v16M16 9l-3 3 3 3" /> :
        <><rect x="5.5" y="7" width="6" height="10" rx="1.5" fill="currentColor" stroke="none"/><path d="m15 9 3 3-3 3"/></>}
    </svg>
  </button>;
}

export function SidebarBody({ floating, toggle, mobile, enabled, open, setOpen, children }) {
  const body = useRef(null);
  const hover = enabled && floating && !mobile;
  useEffect(() => {
    if (!hover) return;
    let timer;
    const panel = () => body.current.querySelector(".sidebar, .notes aside");
    function outside(e) {
      if (e.target.closest('.sidebar, .notes aside, [aria-label="Toggle sidebar"]')) {
        clearTimeout(timer);
        timer = null;
        return;
      }
      if (!body.current.contains(e.target) && !e.target.closest(".topbar")) return;
      if (e.type === "pointerdown") {
        if (open) setOpen(false);
        return;
      }
      if (e.pointerType !== "mouse" || e.buttons) return;
      const bounds = body.current.getBoundingClientRect();
      const atEdge = e.clientX <= bounds.left + 9 && e.clientY >= bounds.top && e.clientY <= bounds.bottom;
      if (atEdge === open) {
        clearTimeout(timer);
        timer = null;
      } else if (!timer) {
        timer = setTimeout(() => {
          timer = null;
          if (!document.querySelector('.overlay, [class*="modal-backdrop"]') &&
              !panel()?.querySelector(":focus-visible")) setOpen(!open);
        }, open ? 350 : 120);
      }
    }
    document.addEventListener("pointermove", outside);
    document.addEventListener("pointerdown", outside);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointermove", outside);
      document.removeEventListener("pointerdown", outside);
    };
  }, [hover, open, setOpen]);
  return <Mode.Provider value={{ floating, mobile, toggle }}>
    <div ref={body} className="app-body" data-floating={enabled && floating}>
      {children}
    </div>
  </Mode.Provider>;
}
