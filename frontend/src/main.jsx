import { AuthProvider } from "./context/AuthContext.jsx";
import { Consent } from "./pages/Connections.jsx";
import EmailAction from "./pages/EmailAction.jsx";
import PublicSite, { pages } from "./PublicSite.jsx";
import { Capacitor } from "@capacitor/core";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { TaskProvider } from "./context/TaskContext.jsx";
import { HabitProvider } from "./context/HabitContext.jsx";
import { RouterProvider } from "./router/Router.jsx";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/shared.css";

const path = location.pathname.replace(/\/+$/, "") || "/";
const isWeb = !Capacitor.isNativePlatform();
const link = isWeb && path === "/app/tasks" && /^#(verify|reset)=([\w-]{43,128})$/.exec(location.hash);
const connect = isWeb && path === "/app/profile" && /^#connect=([\w-]{43})$/.exec(location.hash);
if (link || connect) history.replaceState(null, "", path);
const publicPage = isWeb && Object.hasOwn(pages, path);
if (publicPage) document.title = pages[path] + " · Taskly";
if (isWeb && import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(console.warn);
}

ReactDOM.createRoot(document.getElementById("root")).render(
  link ? <EmailAction action={link[1]} token={link[2]} /> :
  publicPage ? <PublicSite path={path} /> : <AuthProvider>
  {connect ? <Consent flow={connect[1]} /> : <RouterProvider>
    <TaskProvider>
      <HabitProvider>
        <App />
      </HabitProvider>
    </TaskProvider>
  </RouterProvider>}
  </AuthProvider>
);
