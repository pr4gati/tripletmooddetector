# TripleT Mood Detector

A browser-based interactive experience that uses real-time hand gesture and facial expression detection to animate the **Tung Tung Tung Sahur** character alongside your face.

## What it does

- Tracks your **face** via webcam and positions the Tung Tung Tung GIF next to it in real time
- Detects your **facial expressions** (happy, sad, angry, disgusted, surprised, neutral) and reacts with matching colored glow effects and particle animations
- Reads your **hand gestures** to control the character and toggle visual effects

## Tech stack

- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/overview) — hand landmark detection + face landmark detection with blendshape outputs
- [Three.js](https://threejs.org/) — WebGL rendering for glow effects, particles, and the angry ring
- Vanilla JS + HTML Canvas — UI overlays and expression labels

## How to use

Open `index.html` in a browser (a local server is recommended for webcam access). Grant camera permission when prompted and wait for the models to load.

### Hand gestures

| Gesture | Action |
|---|---|
| ✊ Fist | Freeze the character |
| 🖐 Open palm | Unfreeze the character |
| ✌️ Peace sign | Turn **aura mode on** |
| 🤞 Crossed fingers | Turn **aura mode off** |

### Aura mode

When aura mode is active, the app reads your facial expression and applies visual effects:

| Expression | Effect |
|---|---|
| 😊 Happy | Gold glow |
| 😢 Sad | Blue glow |
| 😠 Angry | Red glow + pulsing ring |
| 🤢 Disgusted | Green glow |
| 😲 Surprised | Pink glow + confetti |
| 😐 Neutral | No effect |

A face bounding box rendered in the expression's color also appears around your face while aura mode is on.

## Running locally

Any static file server works:

```bash
npx serve .
# or
python3 -m http.server
```

Then open `http://localhost:3000` (or whatever port the server prints).

## Public site

Available at https://www.pragatimettu.com/triplet/ 

