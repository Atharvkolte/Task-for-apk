import { registerPlugin } from "@capacitor/core";

// Register the native widget bridge exactly once and share it.
export const TasklyWidget = registerPlugin("TasklyWidget");
