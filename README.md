# Tally — split bills with friends

A tiny, fast bill tracker for a group of friends. Log who paid for what, and
Tally works out who owes whom — simplified down to the fewest possible
transfers, so you never see more than one amount between the same two
people.

No sign-up, no server, no database. Everything lives in your browser's
local storage, right there on your phone.

## Features

- Add any number of people to a shared tab
- Log an expense with a title, amount, date & time, who paid, and who it
  should be split between
- Split equally, or enter a custom amount per person when the bill wasn't
  shared evenly
- Every expense gets a serial number automatically
- A **Balances** tab that always shows the minimum number of transfers
  needed to settle everyone up (e.g. "C owes A ₹370"), plus each person's
  net position
- Built mobile-first: bottom tab bar, a thumb-friendly add button, and
  bottom sheets for forms — works great added to your phone's home screen
- Export/import a JSON backup from Settings (the gear icon), since data
  stays local to one browser

## Run it locally

No build step. Just open `index.html` in a browser, or serve the folder
with any static server, e.g.:

```bash
python3 -m http.server 8000
```

then visit `http://localhost:8000`.

## Publish it on GitHub Pages

1. Create a new repository on GitHub (public or private — Pages works
   for both on paid plans; public repos get it free).
2. Push these files to the repository root (or to a `/docs` folder —
   either works, you'll choose which in step 4):
   ```bash
   git init
   git add .
   git commit -m "Add Tally bill tracker"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
3. On GitHub, open your repo → **Settings** → **Pages** (left sidebar).
4. Under **Build and deployment** → **Source**, choose **Deploy from a
   branch**. Pick the `main` branch and the `/ (root)` folder (or `/docs`
   if that's where you put the files). Click **Save**.
5. GitHub shows a link at the top of that page once it's live — usually
   `https://<your-username>.github.io/<your-repo>/` — ready in a minute
   or two.
6. On your phone, open that link in Chrome or Safari, then use
   "Add to Home Screen" so it opens full-screen like an app.

## A note on your data

Tally saves everything in that browser's local storage — nothing is sent
anywhere. That means:
- Your data stays private to your device and browser.
- It won't automatically appear on another phone or in another browser.
  Use **Settings → Export a backup** to save a `.json` file, then
  **Import a backup** on the other device to bring it across.
- Clearing your browser's site data for this page will erase it, so
  export a backup first if you ever plan to do that.

## Files

```
index.html   structure
style.css    styling (light/dark, mobile-first)
app.js       all the logic: state, splitting, settle-up math
README.md    this file
```
