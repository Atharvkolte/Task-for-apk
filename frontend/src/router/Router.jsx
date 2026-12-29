import { createContext, useCallback, useContext, useEffect, useState } from "react";

export const APP_ROUTES = [
  { id: "todo", label: "Tasks", path: "/app/tasks" },
  { id: "calendar", label: "Calendar", path: "/app/calendar" },
  { id: "notes", label: "Notes", path: "/app/notes" },
  { id: "streak", label: "Habits", path: "/app/habits" },
];

function route(id) {
  return { id, label: id[0].toUpperCase() + id.slice(1), path: "/app/" + id };
}
export const TASK_ROUTES = ["today", "upcoming", "completed"].map(route);
export const ALL_ROUTES = [...APP_ROUTES, ...TASK_ROUTES, route("profile"), route("settings")];
export const primaryTab = tab => TASK_ROUTES.some(r => r.id === tab) ? "todo" : tab;
export const ROUTES = APP_ROUTES; // Kept for backwards compatibility with TopBar

const DEFAULT_PATH = APP_ROUTES[0].path;

function normalizePath(rawPath) {
  const pathOnly = (rawPath || "/").split("?")[0];
  const clean = pathOnly.replace(/\/+$/, "") || "/";
  const legacy = APP_ROUTES.find(r => "/" + r.id === clean);
  if (legacy) return legacy.path;
  const match = ALL_ROUTES.find((r) => r.path === clean);
  return match ? match.path : DEFAULT_PATH;
}

const RouterContext = createContext(null);

export function RouterProvider({ children }) {
  const [pathname, setPathname] = useState(() => normalizePath(window.location.pathname));

  useEffect(() => {
    const initial = normalizePath(window.location.pathname);
    if (window.location.pathname !== initial) {
      window.history.replaceState(null, "", initial + window.location.search);
    }
    setPathname(initial);

    const handlePopState = () => {
      const next = normalizePath(window.location.pathname);
      setPathname(next);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = useCallback(
    (to, { replace = false } = {}) => {
      const [rawPath, rawSearch] = to.split("?");
      const nextPath = normalizePath(rawPath);
      const nextFull = rawSearch ? `${nextPath}?${rawSearch}` : nextPath;

      if (nextFull === pathname + window.location.search) return;

      if (replace) {
        window.history.replaceState(null, "", nextFull);
      } else {
        window.history.pushState(null, "", nextFull);
      }
      setPathname(nextPath);
    },
    [pathname]
  );

  const activeRoute = ALL_ROUTES.find((r) => r.path === pathname) || APP_ROUTES[0];

  useEffect(() => {
    document.title = `${activeRoute.label} · Taskly`;
  }, [activeRoute.id, activeRoute.label]);

  return (
    <RouterContext.Provider
      value={{
        pathname,
        tab: activeRoute.id,
        navigate,
      }}
    >
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter() {
  return useContext(RouterContext);
}

export function RouteLink({ to, className = "", onClick, children, ...rest }) {
  const { navigate } = useRouter();

  const handleClick = (e) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to);
  };

  return (
    <a href={to} className={className} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
