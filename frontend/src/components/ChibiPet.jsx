import { useEffect, useRef, useState } from "react";
import { useTasks } from "../context/TaskContext.jsx";
import useLocalStorage from "../hooks/useLocalStorage.js";
import "./ChibiPet.css";

export default function ChibiPet({ chibi, timerActive }) {
  const { completionCount } = useTasks();
  const previousCount = useRef(completionCount);
  const gesture = useRef(null);
  const pet = useRef(null);
  const controls = useRef(null);
  const [editing, setEditing] = useState(false);
  const [size, setSize] = useLocalStorage("taskly-pet-size", null);
  const [position, setPosition] = useState(null);
  const [direction, setDirection] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  const [habitReaction, setHabitReaction] = useState("");
  useEffect(() => {
    let timeout;
    function react(event) {
      setHabitReaction({ check: "✓", count: "+1", timer: "⏱" }[event.detail]);
      clearTimeout(timeout);
      timeout = setTimeout(() => setHabitReaction(""), 1800);
    }
    window.addEventListener("habit-progress", react);
    return () => { window.removeEventListener("habit-progress", react); clearTimeout(timeout); };
  }, []);
  const [hop, setHop] = useState(0);

  const [relaxed, setRelaxed] = useState(false);
  const relaxationTimer = useRef(null);

  useEffect(() => () => {
    clearTimeout(gesture.current?.timer);
    clearTimeout(relaxationTimer.current);
  }, []);

  useEffect(() => {
    if (!editing) return;
    function dismiss(event) {
      if (event.type === "keydown" && event.key !== "Escape") return;
      if (event.type === "pointerdown" &&
          (pet.current.contains(event.target) || controls.current.contains(event.target))) return;
      clearTimeout(gesture.current?.timer);
      gesture.current = null;
      setDirection(0);
      setEditing(false);
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", dismiss);
    };
  }, [editing]);

  useEffect(() => {
    if (previousCount.current === completionCount) return;
    previousCount.current = completionCount;
    setCelebrating(true);
    const timer = setTimeout(() => setCelebrating(false), 2000);
    return () => clearTimeout(timer);
  }, [completionCount]);

  function start(event) {
    if (event.button !== 0 || gesture.current) return;
    clearTimeout(relaxationTimer.current);
    setRelaxed(false);
    const rect = event.currentTarget.getBoundingClientRect();
    const drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      left: rect.left, top: rect.top, lastX: event.clientX, unlocked: editing,
    };
    gesture.current = drag;
    if (!editing) {
      drag.timer = setTimeout(() => {
        drag.unlocked = true;
        setEditing(true);
      }, 500);
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event) {
    const drag = gesture.current;
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 10) return;
    if (!drag.unlocked) {
      clearTimeout(drag.timer);
      drag.moved = true;
      const withinPet = event.clientX >= drag.left && event.clientY >= drag.top &&
        event.clientX <= drag.left + pet.current.offsetWidth &&
        event.clientY <= drag.top + pet.current.offsetHeight;
      if (withinPet) {
        drag.petted = true;
        setRelaxed(true);
      }
      return;
    }
    drag.moved = true;
    if (event.clientX !== drag.lastX) setDirection(event.clientX < drag.lastX ? -1 : 1);
    else setDirection(value => value || 1);
    drag.lastX = event.clientX;
    const button = event.currentTarget;
    setPosition({
      left: Math.max(0, Math.min(drag.left + dx, innerWidth - button.offsetWidth)),
      top: Math.max(0, Math.min(drag.top + dy, innerHeight - button.offsetHeight)),
    });
  }

  function finish(event) {
    const drag = gesture.current;
    if (drag?.id !== event.pointerId) return;
    clearTimeout(drag.timer);
    if (drag.petted) {
      relaxationTimer.current = setTimeout(() => setRelaxed(false), 1800);
    } else if (event.type === "pointerup" && !drag.unlocked && !drag.moved) {
      setHop(value => value + 1);
    }
    gesture.current = null;
    setDirection(0);
  }

  let pose = chibi.happy;
  if (direction) pose = chibi.running;
  else if (celebrating) pose = chibi.done;
  else if (habitReaction === "✓") pose = chibi.done;
  else if (habitReaction === "+1") pose = chibi.running;
  else if (timerActive || habitReaction || relaxed) pose = chibi.relaxed;

  return (
    <>
    <button ref={pet} type="button" className="chibi-pet" aria-expanded={editing}
      aria-label={`Make ${chibi.name} hop`} title="Tap to hop · Stroke to relax · Hold to move or resize"
      style={{
        "--pet-size": size ? `${size}px` : undefined,
        left: position && `clamp(0px, ${position.left}px, 100% - var(--pet-size))`,
        top: position && `clamp(0px, ${position.top}px, 100% - var(--pet-size))`,
      }}
      onContextMenu={event => event.preventDefault()}
      onKeyDown={event => { if (event.key === "F2") setEditing(true); }}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish}
      onPointerCancel={finish} onLostPointerCapture={finish}
      onClick={event => { if (event.detail === 0) setHop(value => value + 1); }}>
      <span style={{ transform: direction < 0 ? "scaleX(-1)" : undefined }}>
        <img key={hop} draggable="false" alt=""
          className={direction ? "chibi-run" : hop && !editing ? "chibi-hop" : ""}
          onAnimationEnd={() => setHop(0)}
          src={pose} />
        {habitReaction && <b className="habit-reaction">{habitReaction}</b>}
        {timerActive && <i className="chibi-timer-indicator" aria-label="Timer running">⏱</i>}
        {relaxed && !celebrating && <i className="chibi-heart" aria-hidden="true">♥</i>}
      </span>
    </button>
    {editing && (
      <div ref={controls} className="chibi-controls"
        data-top={!position || position.top > window.innerHeight / 2}>
        <label htmlFor="chibi-size">Size</label>
        <input id="chibi-size" type="range" min="48" max="144"
          value={size ?? pet.current.offsetWidth}
          onChange={event => setSize(event.target.valueAsNumber)} />
        <button type="button" onClick={() => setEditing(false)}>Done</button>
      </div>
    )}
    </>
  );
}
