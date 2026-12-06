// Assembles the server the desktop app runs (electron/main.mjs) after
// `npm run build`: the Next.js standalone output plus what it doesn't copy by
// itself, the static chunks and public/ (with the offline worker). The same
// three pieces the Dockerfile copies.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const standalone = path.join(root, ".next", "standalone");
const out = path.join(root, "dist", "desktop-server");

if (!fs.existsSync(path.join(standalone, "server.js"))) {
  console.error(`No ${path.join(standalone, "server.js")}: run "npm run build" first.`);
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(standalone, out, { recursive: true });
fs.cpSync(path.join(root, ".next", "static"), path.join(out, ".next", "static"), { recursive: true });
fs.cpSync(path.join(root, "public"), path.join(out, "public"), { recursive: true });
// Local env files must not ship inside the installer.
for (const name of fs.readdirSync(out)) {
  if (name.startsWith(".env")) fs.rmSync(path.join(out, name), { force: true });
}
console.log(`Desktop server ready in ${path.relative(root, out)}`);
