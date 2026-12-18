export const LOOPBACK = "127.0.0.1";
export const DEFAULT_PORT = 3000;
export const MAX_BODY_BYTES = 64 * 1024;
export const ASSETS: Record<string, [string, string]> = {
  "/": ["dist/index.html", "text/html"],
  "/app.js": ["dist/app.js", "text/javascript"],
  "/app.css": ["dist/app.css", "text/css"],
};
