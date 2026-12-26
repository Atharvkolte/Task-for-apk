import { useEffect, useRef, useState } from "react";
import { CheckIcon } from "../common/Icons.jsx";

export default function TaskCheckButton({ checked, onToggle, small = false }) {
  const [pending, setPending] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleClick = (event) => {
    event.stopPropagation();
    if (pending) return;
    if (checked || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onToggle();
      return;
    }
    setPending(true);
    timer.current = window.setTimeout(() => {
      setPending(false);
      onToggle();
    }, 520);
  };

  return <button type="button"
    className={`check task-check ${small ? "small" : ""} ${checked || pending ? "checked-state" : ""} ${pending ? "just-completed" : ""}`}
    aria-label={checked ? "Mark task incomplete" : "Complete task"}
    aria-pressed={checked || pending} onClick={handleClick}>
    {(checked || pending) && <CheckIcon size={small ? 11 : 14} />}

  </button>;
}
