import type { CursorRequest, CursorState, ErrorResponse, ModeRequest, StepRequest } from "@chess-coach/shared";
import { SERVER_PORT, WS_PATH } from "@chess-coach/shared";

export const SERVER_URL: string = (import.meta.env.SERVER_URL as string | undefined) ?? `http://localhost:${SERVER_PORT}`;
export const WS_URL = SERVER_URL.replace(/^http/, "ws") + WS_PATH;

// The web app never moves its own cursor: these calls only ask the server, and the board
// updates when the matching cursor.changed event arrives.
async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(SERVER_URL + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as ErrorResponse).error?.message ?? `${path} failed (${res.status})`);
  return data as T;
}

function report(err: unknown) {
  console.error(err);
}

export const api = {
  cursor: (body: CursorRequest) => post<CursorState>("/api/cursor", body).catch(report),
  step: (body: StepRequest) => post<CursorState>("/api/step", body).catch(report),
  mode: (body: ModeRequest) => post<CursorState>("/api/mode", body).catch(report),
};
