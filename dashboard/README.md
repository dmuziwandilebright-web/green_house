# Dashboard (VS Code friendly)

This is a local realtime dashboard that:
- reads Arduino UNO moisture values over **USB serial**
- shows **realtime bar graphs**
- lets you change thresholds/invert/auto/buzzer and sends settings back to the UNO

## Setup

1. Upload the Arduino sketch in `arduino/green_house_uno/green_house_uno.ino`.
2. Plug the UNO into your PC (USB).

## Run

From `dashboard/`:
- Install: `npm install`
- Start: `npm run dev`

Then open: `http://localhost:5173`

## Selecting the serial port

By default it will try to auto-detect an Arduino port. If it picks the wrong one, pass it explicitly:
- macOS: `npm run dev -- --port=/dev/tty.usbmodemXXXX`
- Linux: `npm run dev -- --port=/dev/ttyACM0`
- Windows: `npm run dev -- --port=COM3`

You can also set `SERIAL_PORT`:
- `SERIAL_PORT=/dev/ttyACM0 npm run dev`

