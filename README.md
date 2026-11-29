# Yaadkaro

Voice-first active recall for Indian students. Pick a deck, tap Start, and the app reads each
question aloud. You speak the answer, it scores it by meaning, rates it (Again / Hard / Good / Easy)
and schedules the card to come back later (30 s / 1 min / 10 min / 3 days, growing by 2.5x).

Needs **Chrome or Edge** (Web Speech API). Works with no API keys.

## Run with Docker (one command)

    docker compose up --build

Open http://localhost:3000. Without `ANTHROPIC_API_KEY` the app scores by fuzzy keyword matching
and shows "AI key not set". To turn on AI scoring: `cp .env.example .env`, add the key, rerun.

## Run without Docker

    node server.js      # Node 18+

## Deploy free on Vercel

1. Push this repo to GitHub (public).
2. vercel.com > Add New > Project > import the repo.
3. Framework Preset: **Other**. Leave build command and output directory empty (Vercel serves `public/` and `api/`).
4. Optional: Settings > Environment Variables > add `ANTHROPIC_API_KEY`.
5. Deploy. Vercel gives you an https URL (https is required for the mic).

## CSV format (import and export)

    deck,language,question,answer,keywords
    Class 10 Biology,en,What is the function of mitochondria?,It produces energy for the cell,energy;ATP;powerhouse

`language` is `en` or `hi`. Keywords are separated by semicolons. Wrap fields containing commas in double quotes.

## Layout

- `server.js`, `Dockerfile`, `docker-compose.yml`: Docker app
- `public/`: UI (`app.js` has the voice flow, `score.js` the scoring)
- `lib/api.js`, `api/`: scoring API, shared by Docker and Vercel
