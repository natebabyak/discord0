export function isAbsolutePath(path: string): boolean {
  return (
    typeof path === "string" &&
    path.startsWith("/") &&
    !path.startsWith("//") &&
    new URL(`http://localhost${path}`).pathname === path
  );
}
