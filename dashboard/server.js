import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { Server as SocketIOServer } from "socket.io";
import { SerialPort } from "serialport";
import { ReadlineParser } from "@serialport/parser-readline";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT ? Number(process.env.PORT) : 5173;
const BAUD = process.env.BAUD ? Number(process.env.BAUD) : 115200;
const SERIAL_PATH = process.env.SERIAL_PORT || "";

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, "public")));

function pickSerialPathFromArgs() {
  const arg = process.argv.find((a) => a.startsWith("--port="));
  if (!arg) return "";
  return arg.slice("--port=".length);
}

async function resolveSerialPath() {
  const fromArg = pickSerialPathFromArgs();
  if (fromArg) return fromArg;
  if (SERIAL_PATH) return SERIAL_PATH;

  const ports = await SerialPort.list();
  if (!ports.length) return "";

  const likely = ports.find((p) => (p.manufacturer || "").toLowerCase().includes("arduino"));
  return (likely?.path || ports[0].path) ?? "";
}

function sanitizeCfgLine(line) {
  const trimmed = String(line || "").trim();
  if (!trimmed.startsWith("CFG ")) return null;
  if (trimmed.length > 160) return null;
  if (trimmed.includes("\n") || trimmed.includes("\r")) return null;
  return trimmed;
}

let port = null;
let lastStatus = null;

async function openSerial() {
  const serialPath = await resolveSerialPath();
  if (!serialPath) {
    console.error("No serial port detected. Provide one: npm run dev -- --port=/dev/ttyACM0");
    return;
  }

  port = new SerialPort({ path: serialPath, baudRate: BAUD, autoOpen: false });
  const parser = port.pipe(new ReadlineParser({ delimiter: "\n" }));

  port.on("error", (err) => {
    console.error("Serial error:", err.message);
    io.emit("serial:error", { message: err.message });
  });

  port.on("close", () => {
    io.emit("serial:close", {});
  });

  parser.on("data", (line) => {
    const text = String(line).trim();
    if (!text.startsWith("{")) return;
    try {
      const msg = JSON.parse(text);
      lastStatus = msg;
      io.emit("status", msg);
    } catch {
      // ignore malformed JSON lines
    }
  });

  await new Promise((resolve, reject) => {
    port.open((err) => (err ? reject(err) : resolve()));
  });

  console.log(`Serial connected: ${serialPath} @ ${BAUD}`);
  io.emit("serial:open", { path: serialPath, baud: BAUD });

  // Ask device for one immediate status snapshot
  port.write("CFG PING\n");
}

io.on("connection", (socket) => {
  socket.emit("hello", { ok: true, baud: BAUD });
  if (lastStatus) socket.emit("status", lastStatus);

  socket.on("cfg", (payload) => {
    if (!port || !port.writable) return;
    const line = sanitizeCfgLine(payload?.line);
    if (!line) return;
    port.write(line + "\n");
  });
});

server.listen(PORT, async () => {
  console.log(`Dashboard: http://localhost:${PORT}`);
  try {
    await openSerial();
  } catch (e) {
    console.error("Failed to open serial:", e?.message || e);
  }
});

