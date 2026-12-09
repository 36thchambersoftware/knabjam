export const appName = "Nabjam";

export const userRoles = [
  "collector",
  "artist",
  "moderator",
  "admin",
] as const;

export type UserRole = (typeof userRoles)[number];
