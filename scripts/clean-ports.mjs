import { execSync } from "node:child_process";

const ports = [3000, 3001];

for (const port of ports) {
  try {
    if (process.platform === "win32") {
      const output = execSync("netstat -ano -p tcp", { encoding: "utf8" });
      const lines = output.split("\n");
      const pids = new Set();
      for (const line of lines) {
        if (line.includes(`:${port} `) && line.includes("LISTENING")) {
          const parts = line.trim().split(/\s+/);
          const pid = parts[parts.length - 1];
          if (pid && pid !== "0" && pid !== String(process.pid)) {
            pids.add(pid);
          }
        }
      }
      for (const pid of pids) {
        try {
          execSync(`taskkill /F /PID ${pid}`, { stdio: "ignore" });
          console.log(`[clean-ports] Port ${port} libéré (PID ${pid} arrêté).`);
        } catch {}
      }
    } else {
      try {
        execSync(`fuser -k ${port}/tcp`, { stdio: "ignore" });
      } catch {}
    }
  } catch {}
}
