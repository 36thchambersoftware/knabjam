export const appName = "Knabjam";

export const userRoles = [
  "collector",
  "artist",
  "moderator",
  "admin",
] as const;

export type UserRole = (typeof userRoles)[number];
