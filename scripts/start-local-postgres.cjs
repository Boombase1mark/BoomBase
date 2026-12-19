// Only start the workspace-specific cluster when it has been provisioned.
const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");
const root = join(__dirname, "..", ".local-postgres");
const data = join(root, "data");
const ctl = join(root, "node_modules", "@embedded-postgres", "windows-x64", "native", "bin", "pg_ctl.exe");
if (process.platform === "win32" && existsSync(join(data, "PG_VERSION")) && existsSync(ctl)) {
  const run = (...args) => spawnSync(ctl, ["-D", data, ...args], {windowsHide: true, stdio: "inherit"});
  if (run("status").status !== 0) {
    const result = run("-l", join(root, "server.log"), "-o", "-h 127.0.0.1 -p 55432", "-w", "start");
    if (result.status !== 0) process.exit(1);
  }
}
