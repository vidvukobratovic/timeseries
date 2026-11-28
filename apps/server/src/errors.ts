import type { ErrorCode } from "./types";

const STATUS: Record<ErrorCode, number> = {
  no_game: 404,
  analyzing: 409,
  illegal_move: 400,
  bad_url: 400,
  fetch_failed: 502,
  not_found: 404,
  game_in_progress: 409,
};

/** Thrown anywhere in the server; the HTTP layer turns it into `{ error: { code, message } }`. */
export class ApiError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.status = STATUS[code];
  }
}
