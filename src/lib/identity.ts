export function matchesAdminUsername(
  username: string,
  adminUsername: string | null | undefined
): boolean {
  return Boolean(
    adminUsername && username.toLowerCase() === adminUsername.toLowerCase()
  );
}
