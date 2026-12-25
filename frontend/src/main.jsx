import { AuthProvider } from "./context/AuthContext.jsx";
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
const publicPage = isWeb && Object.hasOwn(pages, path);
if (publicPage) document.title = pages[path] + " · Taskly";
if (isWeb && import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(console.warn);
}

ReactDOM.createRoot(document.getElementById("root")).render(
  publicPage ? <PublicSite path={path} /> : <AuthProvider>
  <RouterProvider>
    <TaskProvider>
      <HabitProvider>
        <App />
      </HabitProvider>
    </TaskProvider>
  </RouterProvider>
  </AuthProvider>
);
