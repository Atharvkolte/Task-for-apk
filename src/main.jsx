import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { TaskProvider } from "./context/TaskContext.jsx";
import { HabitProvider } from "./context/HabitContext.jsx";
import { RouterProvider } from "./router/Router.jsx";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/shared.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <RouterProvider>
    <TaskProvider>
      <HabitProvider>
        <App />
      </HabitProvider>
    </TaskProvider>
  </RouterProvider>
);
