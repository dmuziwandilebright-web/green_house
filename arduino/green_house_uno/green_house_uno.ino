/*
  Green House (UNO) - 3 moisture zones + 3 LEDs + central buzzer

  Hardware
  - Moisture sensors (analog): A0, A1, A2
  - LEDs (with ~220Ω resistor to GND): D3, D5, D6
  - Buzzer (active recommended): D9

  Serial protocol (USB, 115200, newline-delimited)
  - Device -> Host: JSON per line:
      {"t":12345,"m":[512,498,700],"dry":[0,1,0],"led":[0,1,0],"buzz":1,"thr":[500,500,500],"inv":[0,0,0],"auto":1,"buzEn":1}
  - Host -> Device: ASCII commands per line (start with "CFG "):
      CFG THR <zone0-2> <0-1023>
      CFG INV <zone0-2> <0|1>
      CFG AUTO <0|1>
      CFG BUZ <0|1>
      CFG LED <zone0-2> <0|1>     (only takes effect when AUTO=0)
      CFG PING
*/

#include <Arduino.h>

static const uint8_t kZoneCount = 3;

static const uint8_t kMoistPins[kZoneCount] = {A0, A1, A2};
static const uint8_t kLedPins[kZoneCount] = {3, 5, 6};
static const uint8_t kBuzzerPin = 9;

struct Settings {
  uint16_t threshold[kZoneCount];
  bool invert[kZoneCount];
  bool autoControl;
  bool buzzerEnabled;
  bool manualLed[kZoneCount];
};

static Settings settings = {
  {500, 500, 500},
  {false, false, false},
  true,
  true,
  {false, false, false},
};

static uint16_t moisture[kZoneCount] = {0, 0, 0};
static bool dry[kZoneCount] = {false, false, false};
static bool ledState[kZoneCount] = {false, false, false};
static bool buzzerState = false;

static const uint16_t kSamplePeriodMs = 200;
static uint32_t lastSampleMs = 0;

static const uint16_t kBuzzerBeepOnMs = 120;
static const uint16_t kBuzzerBeepOffMs = 380;
static uint32_t lastBeepToggleMs = 0;
static bool beepOn = false;

static void applyOutputs() {
  for (uint8_t i = 0; i < kZoneCount; i++) {
    digitalWrite(kLedPins[i], ledState[i] ? HIGH : LOW);
  }

  if (!settings.buzzerEnabled || !buzzerState) {
    digitalWrite(kBuzzerPin, LOW);
    beepOn = false;
    return;
  }

  const uint32_t now = millis();
  const uint16_t interval = beepOn ? kBuzzerBeepOnMs : kBuzzerBeepOffMs;
  if (now - lastBeepToggleMs >= interval) {
    lastBeepToggleMs = now;
    beepOn = !beepOn;
  }
  digitalWrite(kBuzzerPin, beepOn ? HIGH : LOW);
}

static void computeStates() {
  bool anyDry = false;
  for (uint8_t i = 0; i < kZoneCount; i++) {
    const bool isDry = settings.invert[i] ? (moisture[i] > settings.threshold[i])
                                         : (moisture[i] < settings.threshold[i]);
    dry[i] = isDry;
    anyDry = anyDry || isDry;

    if (settings.autoControl) {
      ledState[i] = isDry;
    } else {
      ledState[i] = settings.manualLed[i];
    }
  }
  buzzerState = settings.autoControl ? anyDry : false;
}

static bool readLine(String &outLine) {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') return true;
    outLine += c;
    if (outLine.length() > 160) { // safety
      outLine = "";
      return false;
    }
  }
  return false;
}

static void sendStatus() {
  Serial.print("{\"t\":");
  Serial.print(millis());
  Serial.print(",\"m\":[");
  for (uint8_t i = 0; i < kZoneCount; i++) {
    if (i) Serial.print(",");
    Serial.print(moisture[i]);
  }
  Serial.print("],\"dry\":[");
  for (uint8_t i = 0; i < kZoneCount; i++) {
    if (i) Serial.print(",");
    Serial.print(dry[i] ? 1 : 0);
  }
  Serial.print("],\"led\":[");
  for (uint8_t i = 0; i < kZoneCount; i++) {
    if (i) Serial.print(",");
    Serial.print(ledState[i] ? 1 : 0);
  }
  Serial.print("],\"buzz\":");
  Serial.print((settings.buzzerEnabled && buzzerState) ? 1 : 0);
  Serial.print(",\"thr\":[");
  for (uint8_t i = 0; i < kZoneCount; i++) {
    if (i) Serial.print(",");
    Serial.print(settings.threshold[i]);
  }
  Serial.print("],\"inv\":[");
  for (uint8_t i = 0; i < kZoneCount; i++) {
    if (i) Serial.print(",");
    Serial.print(settings.invert[i] ? 1 : 0);
  }
  Serial.print("],\"auto\":");
  Serial.print(settings.autoControl ? 1 : 0);
  Serial.print(",\"buzEn\":");
  Serial.print(settings.buzzerEnabled ? 1 : 0);
  Serial.println("}");
}

static void handleCommand(const String &line) {
  if (!line.startsWith("CFG ")) return;

  // Very small parser to avoid heavy String splitting.
  // Expected: CFG <KEY> ...
  int p1 = line.indexOf(' ', 4);
  if (p1 < 0) return;
  String key = line.substring(4, p1);
  key.toUpperCase();

  auto parseIntAt = [&](int start, int &value, int &nextPos) -> bool {
    while (start < (int)line.length() && line[start] == ' ') start++;
    if (start >= (int)line.length()) return false;
    int end = start;
    bool neg = false;
    if (line[end] == '-') { neg = true; end++; }
    if (end >= (int)line.length() || line[end] < '0' || line[end] > '9') return false;
    long v = 0;
    while (end < (int)line.length() && line[end] >= '0' && line[end] <= '9') {
      v = v * 10 + (line[end] - '0');
      end++;
    }
    if (neg) v = -v;
    value = (int)v;
    nextPos = end;
    return true;
  };

  int pos = p1 + 1;

  if (key == "PING") {
    sendStatus();
    return;
  }

  if (key == "AUTO") {
    int v = 0, next = 0;
    if (!parseIntAt(pos, v, next)) return;
    settings.autoControl = (v != 0);
    return;
  }

  if (key == "BUZ") {
    int v = 0, next = 0;
    if (!parseIntAt(pos, v, next)) return;
    settings.buzzerEnabled = (v != 0);
    return;
  }

  if (key == "THR") {
    int zone = 0, next = 0;
    if (!parseIntAt(pos, zone, next)) return;
    int thr = 0, next2 = 0;
    if (!parseIntAt(next, thr, next2)) return;
    if (zone < 0 || zone >= (int)kZoneCount) return;
    if (thr < 0) thr = 0;
    if (thr > 1023) thr = 1023;
    settings.threshold[zone] = (uint16_t)thr;
    return;
  }

  if (key == "INV") {
    int zone = 0, next = 0;
    if (!parseIntAt(pos, zone, next)) return;
    int inv = 0, next2 = 0;
    if (!parseIntAt(next, inv, next2)) return;
    if (zone < 0 || zone >= (int)kZoneCount) return;
    settings.invert[zone] = (inv != 0);
    return;
  }

  if (key == "LED") {
    int zone = 0, next = 0;
    if (!parseIntAt(pos, zone, next)) return;
    int on = 0, next2 = 0;
    if (!parseIntAt(next, on, next2)) return;
    if (zone < 0 || zone >= (int)kZoneCount) return;
    settings.manualLed[zone] = (on != 0);
    return;
  }
}

void setup() {
  Serial.begin(115200);
  for (uint8_t i = 0; i < kZoneCount; i++) {
    pinMode(kMoistPins[i], INPUT);
    pinMode(kLedPins[i], OUTPUT);
    digitalWrite(kLedPins[i], LOW);
  }
  pinMode(kBuzzerPin, OUTPUT);
  digitalWrite(kBuzzerPin, LOW);
  lastSampleMs = millis();
  lastBeepToggleMs = millis();
}

void loop() {
  static String lineBuf = "";
  if (readLine(lineBuf)) {
    handleCommand(lineBuf);
    lineBuf = "";
  }

  const uint32_t now = millis();
  if (now - lastSampleMs >= kSamplePeriodMs) {
    lastSampleMs = now;
    for (uint8_t i = 0; i < kZoneCount; i++) {
      moisture[i] = analogRead(kMoistPins[i]);
    }
    computeStates();
    applyOutputs();
    sendStatus();
  } else {
    // still allow buzzer pattern to run smoothly
    applyOutputs();
  }
}

