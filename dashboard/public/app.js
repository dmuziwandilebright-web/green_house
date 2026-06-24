const socket = io();

const serialText = document.getElementById("serialText");
const serialPill = document.getElementById("serialPill");
const updateText = document.getElementById("updateText");
const zonesEl = document.getElementById("zones");
const zonesControlsEl = document.getElementById("zonesControls");

const autoToggle = document.getElementById("autoToggle");
const buzzerToggle = document.getElementById("buzzerToggle");

const ZONES = ["Zone 1", "Zone 2", "Zone 3"];

function cfg(line) {
  socket.emit("cfg", { line });
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function pctFromAnalog(v) {
  // Display-only scale. Real moisture depends on sensor & calibration.
  return Math.round((clamp(v, 0, 1023) / 1023) * 100);
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function debounce(fn, ms) {
  let t = null;
  return (...args) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// --- Charts ---
const barCtx = document.getElementById("barChart");
const barChart = new Chart(barCtx, {
  type: "bar",
  data: {
    labels: ZONES,
    datasets: [
      {
        label: "Moisture reading (0–1023)",
        data: [0, 0, 0],
        backgroundColor: ["rgba(70,229,138,.45)", "rgba(70,229,138,.45)", "rgba(70,229,138,.45)"],
        borderColor: ["rgba(70,229,138,.75)", "rgba(70,229,138,.75)", "rgba(70,229,138,.75)"],
        borderWidth: 1
      }
    ]
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: {
      legend: { display: false },
      tooltip: { enabled: true }
    },
    scales: {
      y: {
        min: 0,
        max: 1023,
        ticks: { color: "rgba(232,255,241,.75)" },
        grid: { color: "rgba(255,255,255,.06)" }
      },
      x: {
        ticks: { color: "rgba(232,255,241,.75)" },
        grid: { display: false }
      }
    }
  }
});

// --- UI scaffolding ---
function createZoneCards() {
  zonesEl.innerHTML = "";
  for (let i = 0; i < 3; i++) {
    const card = el("div", "zoneCard");
    card.dataset.zone = String(i);
    const title = el("div", "zoneTitle");
    title.appendChild(el("div", "zoneName", ZONES[i]));
    const badge = el("div", "badge badge-ok", "OK");
    badge.id = `badge-${i}`;
    title.appendChild(badge);
    card.appendChild(title);

    const meter = el("div", "meter");
    const fill = el("div", "fill");
    fill.id = `fill-${i}`;
    meter.appendChild(fill);
    card.appendChild(meter);

    const meta = el("div", "icons");
    const led = el("div", "led");
    led.id = `led-${i}`;
    led.title = "LED state (from Arduino)";
    meta.appendChild(led);

    const value = el("div", "badge", "—");
    value.id = `value-${i}`;
    value.title = "Analog reading";
    meta.appendChild(value);

    const buz = el("div", "buzzer");
    const icon = el("div", "buzzIcon");
    icon.id = `buzzIcon-${i}`;
    const txt = el("div", null, "Buzzer");
    buz.appendChild(icon);
    buz.appendChild(txt);
    meta.appendChild(buz);

    card.appendChild(meta);
    zonesEl.appendChild(card);
  }
}

function createZoneControls() {
  zonesControlsEl.innerHTML = "";
  for (let i = 0; i < 3; i++) {
    const box = el("div", "zoneControl");
    box.dataset.zone = String(i);

    const head = el("div", "zoneHead");
    head.appendChild(el("div", "zoneName", `${ZONES[i]} threshold`));
    const v = el("div", "zoneValue", "—");
    v.id = `thrText-${i}`;
    head.appendChild(v);
    box.appendChild(head);

    const slider = el("input", "slider");
    slider.type = "range";
    slider.min = "0";
    slider.max = "1023";
    slider.step = "1";
    slider.value = "500";
    slider.id = `thr-${i}`;
    box.appendChild(slider);

    const row = el("div", "row");

    const invertWrap = el("label", "toggle mini");
    const inv = el("input");
    inv.type = "checkbox";
    inv.id = `inv-${i}`;
    invertWrap.appendChild(inv);
    invertWrap.appendChild(el("span", "track"));
    invertWrap.appendChild(el("span", "labelText", "Invert"));
    row.appendChild(invertWrap);

    const ledBtn = el("button", "btn");
    ledBtn.id = `manualLed-${i}`;
    ledBtn.textContent = "Manual LED: OFF";
    ledBtn.disabled = true;
    row.appendChild(ledBtn);

    box.appendChild(row);
    zonesControlsEl.appendChild(box);

    const sendThr = debounce((val) => cfg(`CFG THR ${i} ${val}`), 120);

    slider.addEventListener("input", (e) => {
      const val = Number(e.target.value);
      document.getElementById(`thrText-${i}`).textContent = String(val);
      sendThr(val);
    });

    inv.addEventListener("change", (e) => {
      cfg(`CFG INV ${i} ${e.target.checked ? 1 : 0}`);
    });

    ledBtn.addEventListener("click", () => {
      const next = ledBtn.dataset.on === "1" ? 0 : 1;
      ledBtn.dataset.on = String(next);
      ledBtn.textContent = `Manual LED: ${next ? "ON" : "OFF"}`;
      cfg(`CFG LED ${i} ${next}`);
    });
  }
}

createZoneCards();
createZoneControls();

function setSerialState(text, ok) {
  serialText.textContent = text;
  serialPill.style.borderColor = ok ? "rgba(70,229,138,.25)" : "rgba(255,92,92,.35)";
  serialPill.style.background = ok ? "rgba(70,229,138,.10)" : "rgba(255,92,92,.12)";
}

function updateControlEnabled(autoOn) {
  for (let i = 0; i < 3; i++) {
    const btn = document.getElementById(`manualLed-${i}`);
    btn.disabled = autoOn;
  }
}

autoToggle.addEventListener("change", (e) => {
  const on = e.target.checked ? 1 : 0;
  cfg(`CFG AUTO ${on}`);
  updateControlEnabled(!!on);
});

buzzerToggle.addEventListener("change", (e) => {
  cfg(`CFG BUZ ${e.target.checked ? 1 : 0}`);
});

socket.on("serial:open", (info) => {
  setSerialState(`${info.path} @ ${info.baud}`, true);
});
socket.on("serial:close", () => setSerialState("disconnected", false));
socket.on("serial:error", (e) => setSerialState(e?.message || "error", false));

let initializedFromDevice = false;

socket.on("status", (msg) => {
  if (!msg || !Array.isArray(msg.m)) return;
  const m = msg.m;
  const dry = Array.isArray(msg.dry) ? msg.dry : [0, 0, 0];
  const led = Array.isArray(msg.led) ? msg.led : [0, 0, 0];
  const buzz = msg.buzz ? 1 : 0;

  updateText.textContent = new Date().toLocaleTimeString();

  // chart colors: dry zones become orange
  const colors = m.map((_, i) => (dry[i] ? "rgba(255,176,32,.55)" : "rgba(70,229,138,.45)"));
  const borders = m.map((_, i) => (dry[i] ? "rgba(255,176,32,.85)" : "rgba(70,229,138,.75)"));

  barChart.data.datasets[0].data = [m[0] ?? 0, m[1] ?? 0, m[2] ?? 0];
  barChart.data.datasets[0].backgroundColor = colors;
  barChart.data.datasets[0].borderColor = borders;
  barChart.update("none");

  for (let i = 0; i < 3; i++) {
    const val = Number(m[i] ?? 0);
    const pct = pctFromAnalog(val);
    const badge = document.getElementById(`badge-${i}`);
    const fill = document.getElementById(`fill-${i}`);
    const ledEl = document.getElementById(`led-${i}`);
    const value = document.getElementById(`value-${i}`);
    const buzzIcon = document.getElementById(`buzzIcon-${i}`);

    value.textContent = `${val} (${pct}%)`;
    fill.style.width = `${pct}%`;

    const isDry = !!dry[i];
    badge.textContent = isDry ? "DRY" : "OK";
    badge.className = `badge ${isDry ? "badge-dry" : "badge-ok"}`;

    ledEl.className = `led ${led[i] ? "on" : ""}`;
    buzzIcon.className = `buzzIcon ${buzz ? "on" : ""}`;
  }

  if (!initializedFromDevice) {
    initializedFromDevice = true;
    if (typeof msg.auto === "number") autoToggle.checked = !!msg.auto;
    if (typeof msg.buzEn === "number") buzzerToggle.checked = !!msg.buzEn;
    updateControlEnabled(!!autoToggle.checked);

    if (Array.isArray(msg.thr)) {
      for (let i = 0; i < 3; i++) {
        const thr = Number(msg.thr[i] ?? 500);
        const slider = document.getElementById(`thr-${i}`);
        const txt = document.getElementById(`thrText-${i}`);
        slider.value = String(clamp(thr, 0, 1023));
        txt.textContent = String(clamp(thr, 0, 1023));
      }
    }
    if (Array.isArray(msg.inv)) {
      for (let i = 0; i < 3; i++) {
        const inv = !!msg.inv[i];
        const checkbox = document.getElementById(`inv-${i}`);
        checkbox.checked = inv;
      }
    }
  }
});

