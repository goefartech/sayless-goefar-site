# sayless-goefar-site

SAYLESS by Goefar: a culture-first reaction library of GIFs, memes and short videos, with search, a meme and GIF studio, Culture Cues matching, a watchlist and a small photo archive.

- `index.html`, `app.css`, `app.js`: the page
- `data.js`: the 44 reactions and 14 archive records
- `match.js`: phrase and tag matching
- `gifenc.js`: GIF encoder (gifenc 1.0.3, MIT License)
- `media/`: reaction and archive files
- `tests/smoke.js`: browser check with simulated storage

There is no build step. Serve the folder with any static server, for example `python3 -m http.server`.

Uploads, saved lists and downloads use storage provided by Claude artifacts. Hosted anywhere else, those features are unavailable; browsing, search and matching still work.

Run the check with Playwright installed: `node tests/smoke.js 1200 900` (or `390 844` for a phone size).

The starter reactions are AI-generated fictional portraits and are not cleared for commercial use. Archive photographs are from the Library of Congress and are for reference.
