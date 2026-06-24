# Arduino (UNO) firmware

Open `arduino/green_house_uno/green_house_uno.ino` in the Arduino IDE.

**Default pins**
- Moisture sensors: `A0`, `A1`, `A2`
- LEDs: `D3`, `D5`, `D6` (each LED should have a ~`220Ω` resistor)
- Buzzer: `D9` (active buzzer recommended)

## Wiring notes

**Moisture sensors (analog)**
- Each sensor: `VCC -> 5V`, `GND -> GND`, `AO -> A0/A1/A2` (one per zone)

**LEDs**
- For each zone: `D3/D5/D6 -> 220Ω resistor -> LED anode (+)` and `LED cathode (-) -> GND`

**Buzzer**
- If you have an **active buzzer module**: `+ -> D9`, `- -> GND`
- If it’s a **bare buzzer** that draws more current than an Arduino pin can safely supply, drive it with an NPN transistor + base resistor.

**Serial**
- Baud: `115200`
- Output: newline-delimited JSON status (dashboard reads this)
- Input: newline-delimited `CFG ...` commands (dashboard sends these)
