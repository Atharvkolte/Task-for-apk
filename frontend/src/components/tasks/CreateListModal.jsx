import { useEffect, useRef, useState } from "react";
import "./CreateListModal.css";

export default function CreateListModal({ onClose, onCreate }) {
  const [name, setName] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const created = await onCreate(trimmed);
    if (created !== false) onClose();
  };

  return (
    <div
      className="list-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-list-title"
    >
      <form className="list-modal-card" onSubmit={handleSubmit}>
        <h2 id="create-list-title" className="list-modal-title">
          Create new list
        </h2>

        <input
          ref={inputRef}
          type="text"
          className="list-modal-input"
          placeholder="Enter name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <div className="list-modal-actions">
          <button
            type="button"
            className="list-modal-btn cancel"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="list-modal-btn done"
            disabled={!name.trim()}
          >
            Done
          </button>
        </div>
      </form>
    </div>
  );
}
