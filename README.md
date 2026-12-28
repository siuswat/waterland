# Waterland 3D

An interactive **3D water park splash-tower web game** built with Three.js featuring **5 tipping 3D water buckets**:
- **4 Vortex-style Bucket Trios** (`Trio #1`–`#4`): sky-blue 3-arm poles with curved gooseneck feed pipes and 3 glossy golden-yellow tipping buckets each. **Each Trio is controlled individually** with its own **Tip**, **Water Valve (On/Off)**, and **Auto-Tip** toggle (and clicking any individual yellow cup in 3D tips just that cup!).
- **1 huge water bucket** (`HUGE Bucket #5` / `WATERLAND #5`): a giant flared 3D barrel crowning the center of the tower, with golden barrel hoops, warning bell chime, and a park-wide deluge splash.

## Run Locally

Because the 3D game uses ES modules (`importmap`), run it through a local HTTP server:

```bash
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Controls

- **Click any 3D yellow cup or bucket** (or press keys `1`–`4` for the 4 Bucket Trios, `5` for Huge Bucket #5) to tip it.
- **Per-bucket controls** in the bottom dock:
  - **Tip `[1–4]`** — Tip all 3 yellow cups on that Bucket Trio into its color-matched splash zone.
  - **Valve (`On`/`Off`)** — Open or shut off the water pipes feeding that specific Bucket Trio.
  - **Auto** — Toggle automatic tipping when a cup on that Trio reaches 100%.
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

Soak the 3D park guests strolling beneath the 4 splash zones to earn **Score**, build **Combos**, and help charge **HUGE Bucket #5** faster for a massive park-wide splash bonus!
