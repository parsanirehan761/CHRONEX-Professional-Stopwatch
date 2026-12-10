# CHRONEX — Professional Stopwatch

A premium, production-quality stopwatch web app built with **pure HTML5, CSS3 and vanilla JavaScript** — no frameworks, no build step, no dependencies.

![Design direction](https://img.shields.io/badge/theme-dark%20luxury-080B0A) ![Accent](https://img.shields.io/badge/accent-neon%20green-B7FF3C)

## Features

- **Millisecond-accurate timer** powered by `performance.now()` (UI updates via `requestAnimationFrame`, so background-tab throttling never affects accuracy).
- **Start / Pause / Resume / Reset** with a confirmation before clearing recorded laps.
- **Lap & split recording** with lap numbering, fastest/slowest highlighting, average lap and per-lap comparison against the average.
- **Lap history**: delete individual laps, clear all (with confirmation), toggle newest/oldest sort.
- **Export center**: CSV of laps, TXT report, JSON report, and Print / Save-as-PDF — all with dated filenames.
- **Five modes**: General, Sports Training, Running, Gym Workout, Study Session.
- **Session metadata**: session name, activity and notes.
- **Saved sessions** persisted in `localStorage` — view, restore, delete, or export all sessions as JSON. Data survives a page refresh.
- **Dashboard**: total sessions, total recorded time, total laps, best performance and recent sessions.
- **Keyboard shortcuts**: `Space` start/pause, `R` reset, `L` lap, `Esc` close dialogs (automatically disabled while typing).
- **Sound feedback** (Web Audio, opt-out via the speaker toggle) — never plays before user interaction.
- **Accessibility**: semantic markup, ARIA labels, focus states, skip link, full `prefers-reduced-motion` support.
- **Fully responsive**: desktop, laptop, tablet and mobile.

## Run locally

Any static file server works. Two easy options:

```bash
# Option 1 — VS Code: install the "Live Server" extension and click "Go Live"

# Option 2 — Node
npx serve .
```

Then open `http://localhost:3000` (or the port your server reports).

## Deploy free

### GitHub Pages
1. Push this folder to a GitHub repository.
2. Repo → **Settings → Pages** → Source: `main` branch, `/ (root)` → Save.
3. Your app is live at `https://<username>.github.io/<repo>/`.

### Netlify
1. Go to [app.netlify.com](https://app.netlify.com) → **Add new site → Deploy manually**.
2. Drag and drop this folder onto the drop zone.
3. Done — Netlify gives you a free `*.netlify.app` URL. (Or connect the repo for automatic deploys.)

## Custom domain

- **Netlify**: Domain settings → *Add custom domain* → follow the DNS instructions (add the CNAME/A records your registrar gives you). HTTPS is provisioned automatically.
- **GitHub Pages**: Settings → Pages → *Custom domain* → enter your domain, then add a `CNAME` record at your registrar pointing `www` (or the apex) to `<username>.github.io`. Enable *Enforce HTTPS* once the certificate is issued.

## Testing checklist

- [ ] Start, pause, resume, reset all work; confirmation appears before resetting recorded laps.
- [ ] Timer stays accurate after leaving the tab for a minute and returning (it uses wall-clock elapsed time, not frame counting).
- [ ] Lap records lap number, lap duration and total elapsed time.
- [ ] Fastest lap is green-highlighted, slowest red-highlighted, average shown.
- [ ] Deleting a lap re-computes stats correctly; clearing all laps asks for confirmation.
- [ ] Sort toggle flips between newest/oldest.
- [ ] CSV, TXT and JSON downloads open correctly and contain dated filenames.
- [ ] Print opens the browser dialog; choosing "Save as PDF" produces a clean report.
- [ ] Saving a session, refreshing the browser, and restoring the session works.
- [ ] Deleting a session from history works; exporting all sessions produces JSON.
- [ ] Keyboard shortcuts work; they do nothing while typing in a text field.
- [ ] Sound toggle persists after refresh; no sound before first interaction.
- [ ] Layout is usable at 320 px width and on desktop.
- [ ] Escape closes any open dialog.

## Structure

```
├── index.html              # App markup
├── public/favicon.svg      # Favicon
└── src/stopwatch-timer/
    ├── style.css           # Theme, layout, responsive + print styles
    └── script.js           # Timer engine, laps, storage, exports, sounds
```
