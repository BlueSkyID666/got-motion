import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

export const packageRoot = fileURLToPath(new URL("..", import.meta.url));

const types = { ".html": "text/html", ".js": "text/javascript", ".map": "application/json" };

/** Serve the package folder so fixtures can import /dist/index.js. */
export async function serveFixtures() {
  const server = createServer(async (request, response) => {
    const pathname = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
    if (pathname.includes("..")) {
      response.writeHead(400).end();
      return;
    }
    try {
      const body = await readFile(join(packageRoot, pathname));
      response.writeHead(200, { "content-type": types[extname(pathname)] ?? "application/octet-stream" });
      response.end(body);
    } catch {
      response.writeHead(404).end("not found");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: (path) => `http://127.0.0.1:${port}${path}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
