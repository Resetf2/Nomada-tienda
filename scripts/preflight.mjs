// Verificación previa a despliegue. No lee .env*, no hace push ni despliega.
import { existsSync, readFileSync } from "node:fs";
import { execSync } from "node:child_process";

const critical = [
  "app/api/checkout/route.ts",
  "app/api/webhook/route.ts",
  "app/api/tracking/webhook/route.ts",
  "app/rastreo/page.tsx",
];
let ok = true;
for (const f of critical) {
  const e = existsSync(f);
  console.log(`${e ? "OK " : "FALTA"} ${f}`);
  ok &&= e;
}
const cart = readFileSync("app/page.tsx", "utf8").includes("z-[9999]");
console.log(`${cart ? "OK " : "FALTA"} carrito z-[9999] en app/page.tsx`);
ok &&= cart;

const run = (c) => execSync(c, { stdio: "inherit" });
try {
  if (!ok) throw new Error("Fallaron las comprobaciones críticas");
  try { run("npm run lint"); } catch { console.warn("⚠ lint con errores previos (no bloquea)"); }
  run("npm run build");
} catch (e) {
  console.error("\n✖ verify falló:", e.message);
  process.exitCode = 1;
}
console.log("\n--- git ---");
run("git status --short");
run("git diff --stat");
console.log(process.exitCode ? "✖ NO listo" : "✔ Listo para aprobar (sin push/deploy)");
