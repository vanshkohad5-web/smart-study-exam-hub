// Optional local preview server for the vanilla frontend.
const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "frontend");
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".svg": "image/svg+xml",
};

function addSecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  );
}

http.createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:4173");
  addSecurityHeaders(response);
  if (url.searchParams.has("reset_token")) {
    response.setHeader("Cache-Control", "no-store");
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Method not allowed");
    return;
  }
  if (url.pathname === "/") {
    response.writeHead(302, { Location: `/frontend/index.html${url.search}` });
    response.end();
    return;
  }
  let requestPath;
  try {
    requestPath = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400);
    response.end("Invalid path");
    return;
  }
  if (requestPath.includes("\0")) {
    response.writeHead(400);
    response.end("Invalid path");
    return;
  }
  const relativePath = requestPath.startsWith("/frontend/")
    ? requestPath.slice("/frontend/".length)
    : requestPath.replace(/^\/+/, "");
  const filePath = path.resolve(root, relativePath);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    response.setHeader("Content-Type", types[path.extname(filePath)] || "application/octet-stream");
    response.end(content);
  });
}).listen(4173, "127.0.0.1", () => {
  console.log("Smart Study preview: http://127.0.0.1:4173");
});
