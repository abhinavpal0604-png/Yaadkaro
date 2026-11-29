# Yaadkaro

Voice-first active recall for Indian students. Pick a deck, tap Start, and the app reads each
question aloud. You speak the answer, it scores it and rates it. If the answer was wrong or weak
(Again or Hard) the correct answer is shown on screen and spoken. The card then comes back later:
Again after 2 more cards, Hard in 1 minute, Good in 10 minutes, Easy in 3 days. Good and Easy
intervals grow 2.5x each time you recall the card well.

Use **Chrome or Edge** on desktop or Android. Safari on iPhone also works (https only, Siri on,
and you tap "Tap to speak" before each answer). Chrome on iPhone has no speech input.
The app works with no API keys.

## Run with Docker (one command)

    docker compose up --build

Open http://localhost:3000. Three sample decks are built in.

## Scoring: keywords by default, AI optional

Answers are scored 0 to 100.

- **Default (no key needed):** fuzzy keyword matching. Misspellings from accents still count.
  The screen shows "AI key not set".
- **AI scoring (optional):** set `OPENROUTER_API_KEY` and answers are scored by meaning through
  [OpenRouter](https://openrouter.ai). If the AI call fails or is rate limited, the app silently falls
  back to keyword scoring.

To turn AI on: `cp .env.example .env`, paste your key, run `docker compose up --build` again.
The bottom line of the screen should say "AI scoring on".

**Models:** the default is **Claude Sonnet 5.5** (`anthropic/claude-sonnet-5.5`), which is a paid model.
To use any other OpenRouter model, set `OPENROUTER_MODEL` to its id (see https://openrouter.ai/models).
You can list up to 3 ids separated by commas and they are tried in order. Leave it blank for the default.

## Run without Docker

    node server.js      # Node 18+

## Deploy free on Vercel

1. Push this repo to GitHub (public).
2. vercel.com > Add New > Project > import the repo.
3. Framework Preset: **Other**. Leave build command and output directory empty.
4. Optional: add `OPENROUTER_API_KEY` (and `OPENROUTER_MODEL`) under Environment Variables.
5. Deploy. Vercel gives you an https URL (https is required for the mic).

## Layout

- `server.js`, `Dockerfile`, `docker-compose.yml`: Docker app
- `public/`: UI (`app.js` has the voice flow, `score.js` the keyword scoring, `samples.js` the sample decks)
- `lib/api.js`, `api/`: scoring API (OpenRouter plus keyword fallback), shared by Docker and Vercel
