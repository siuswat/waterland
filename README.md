# Waterland 3D

An interactive **3D water park splash-tower web game** built with Three.js featuring **5 tipping 3D water buckets**:
- **4 small Vortex-style tipping buckets** (`Bucket #1`–`#4`): glossy golden-yellow flared rounded-bottom buckets mounted on the splash tower with individual supply pipes, elbow joints, and red handwheel valves. **Each small bucket is controlled individually** with its own **Tip**, **Water Valve (On/Off)**, and **Auto-Tip** toggle.
- **1 huge water bucket** (`HUGE Bucket #5` / `WATERLAND #5`): a giant flared 3D barrel crowning the center of the tower, with golden barrel hoops, warning bell chime, and a park-wide deluge splash.

## Run Locally

Because the 3D game uses ES modules (`importmap`), run it through a local HTTP server:

```bash
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Controls

- **Click any 3D bucket** (or press keys `1`–`4` for the 4 small buckets, `5` for Huge Bucket #5) to tip it.
- **Per-bucket controls** in the bottom dock:
  - **Tip `[1–4]`** — Tip that specific small bucket into its color-matched splash zone.
  - **Valve (`On`/`Off`)** — Open or shut off the water pipe feeding that specific bucket.
  - **Auto** — Toggle automatic tipping when that small bucket reaches 100%.
- **Drag** to orbit the 3D camera, **scroll** to zoom, or use the **Front / Aerial / Close** camera buttons.
- Press `Space` to pause/resume or `M` to toggle Web Audio splash & bell sound effects.

## Graphics (Ultra / High)

Press `Q` or the **✨ Ultra / ⚡ High** button to switch modes. Ultra (default, tuned for Apple M-series iPads) includes:
- Physical sky with image-based reflections
- Pool water with GPU waves that rebound off the walls, planar reflections, refraction, depth-based color absorption, sun glints and foam
- Animated caustics on the pool floor and walls
- Streaked spray droplets, spreading foam rings, mist, and flowing pour streams
- Soft bloom on bright highlights

An FPS badge shows the current frame rate. If the device throttles (e.g. a fanless iPad after long play), quality automatically steps down (resolution → reflection size → bloom) and recovers when performance allows.

## Gameplay

Soak the 3D park guests and playful children with water-wings rushing beneath the 4 small bucket splash zones to earn **Score** and build **Combos**. **HUGE Bucket #5** fills strictly from its own overhead water pipe and rings its water-wheel powered brass bell before unleashing a park-wide splash bonus!
