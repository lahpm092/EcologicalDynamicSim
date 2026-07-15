// Copy the frozen golden fixtures from the shared contract into public/ so Vite serves them.
// Run: npm run sync:fixtures
import { readdirSync, copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..", "..", "contract", "fixtures");
const dst = join(here, "..", "public", "fixtures");

mkdirSync(dst, { recursive: true });
const files = readdirSync(src).filter((f) => f.endsWith(".json"));
for (const f of files) copyFileSync(join(src, f), join(dst, f));
console.log(`synced ${files.length} fixtures -> public/fixtures`);
