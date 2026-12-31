import { useLayoutEffect, useRef, useState } from "react";

export default function NotesSidebar({ mobile, children }) {
  const aside = useRef(null);
  const drag = useRef(null);
  const key = "taskly.notes.width." + (mobile ? "mobile" : "desktop");
  const [preferred, setPreferred] = useState(() => {
    try { return Number(localStorage.getItem(key)) || null; }
    catch { return null; }
  });
  const [space, setSpace] = useState(window.innerWidth);
  useLayoutEffect(() => {
    const parent = aside.current.parentElement;
    const measure = () => setSpace(parent.clientWidth || window.innerWidth);
    measure();
    if (!window.ResizeObserver) {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new window.ResizeObserver(measure);
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);

  const max = mobile ? Math.max(1, space - 32) : Math.max(235, Math.min(640, space - 400));
  const min = Math.min(max, 235);
  const clamp = n => Math.round(Math.min(max, Math.max(min, n)));
  const initial = mobile ? Math.min(space * .86, 330) : Math.min(space * .21, 320);
  const width = clamp(preferred ?? initial);
  function save(value) {
    setPreferred(value);
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, String(value));
    } catch { /* Keep the width for this session. */ }
  }
  return <aside ref={aside} aria-label="Notes sidebar" style={{ width }}>
    {children}
    <div className="note-resizer" role="separator" tabIndex={0} aria-orientation="vertical"
      aria-label="Resize notes sidebar" aria-valuemin={min} aria-valuemax={max}
      aria-valuenow={width} aria-valuetext={width + " pixels"}
      title="Drag to resize · Double-click to reset"
      onDoubleClick={() => save(null)}
      onKeyDown={e => {
        const sizes = { ArrowLeft: width - 16, ArrowRight: width + 16, Home: min, End: max };
        if (!Object.hasOwn(sizes, e.key)) return;
        e.preventDefault();
        save(clamp(sizes[e.key]));
      }}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, offset: width - e.clientX, previous: preferred };
      }}
      onPointerMove={e => {
        if (drag.current?.id === e.pointerId) setPreferred(clamp(e.clientX + drag.current.offset));
      }}
      onPointerUp={e => {
        if (drag.current?.id !== e.pointerId) return;
        save(clamp(e.clientX + drag.current.offset));
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        if (drag.current) setPreferred(drag.current.previous);
        drag.current = null;
      }}
    />
  </aside>;
}
