import { useState, useEffect } from "react";

export default function useLocalStorage(key, initial) {
  const resolveInitial = () => (typeof initial === "function" ? initial() : initial);

  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : resolveInitial();
    } catch {
      return resolveInitial();
    }
  });

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== key) return;
      try {
        setValue(e.newValue ? JSON.parse(e.newValue) : resolveInitial());
      } catch {
        setValue(resolveInitial());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);

  return [value, setValue];
}
