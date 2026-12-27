import { cpSync, mkdirSync } from "node:fs";
const root = "node_modules/cp-sat-wasm/";
mkdirSync("public/solver", { recursive: true });
for (const dir of ["browser", "wasm"])
  cpSync(root + "build/javascript/" + dir, "public/solver/" + dir, {
    recursive: true,
  });
cpSync(root + "LICENSE", "public/solver/LICENSE");
import { stripTypeScriptTypes } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
writeFileSync(
  "public/solver/worker.js",
  stripTypeScriptTypes(readFileSync("src/solver.ts", "utf8")),
);
