import { spawn } from "node:child_process";

/** Open the web app in a new browser tab (macOS `open`, Linux `xdg-open`). Best effort. */
export function openWebApp(url: string): void {
  const cmd = process.platform === "darwin" ? "open" : "xdg-open";
  try {
    const child = spawn(cmd, [url], { stdio: "ignore", detached: true });
    child.on("error", (e) => console.error(`Could not open ${url}: ${e.message}`));
    child.unref();
  } catch (e) {
    console.error(`Could not open ${url}:`, e);
  }
}
