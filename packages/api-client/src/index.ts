import type { ZodType } from "zod";

export interface ApiProblem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  requestId?: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly problem: ApiProblem,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(
  input: string | URL,
  responseSchema: ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("accept", "application/json, application/problem+json");

  const response = await fetch(input, { ...init, headers });
  const payload: unknown = await response.json();

  if (!response.ok) {
    if (!isApiProblem(payload)) {
      throw new Error(`API returned an invalid problem response (${response.status}).`);
    }
    throw new ApiError(payload.detail ?? payload.title, response.status, payload);
  }

  return responseSchema.parse(payload);
}

function isApiProblem(value: unknown): value is ApiProblem {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  return (
    "type" in value &&
    typeof value.type === "string" &&
    "title" in value &&
    typeof value.title === "string" &&
    "status" in value &&
    typeof value.status === "number"
  );
}
