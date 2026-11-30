// Shared by server.js (Docker) and api/*.js (Vercel serverless).
// AI scoring goes through OpenRouter. No key (or any failure) falls back to keyword scoring.
const { localScore, rate } = require('../public/score.js');

const hasKey = () => !!process.env.OPENROUTER_API_KEY;

// Default model: Claude Sonnet 5.5. Set OPENROUTER_MODEL to use any other OpenRouter model
// (one id, or up to 3 separated by commas, tried in order). Blank means the default.
const DEFAULT_MODELS = 'anthropic/claude-sonnet-5.5';
const models = () => (process.env.OPENROUTER_MODEL || DEFAULT_MODELS).split(',').map(m => m.trim()).filter(Boolean).slice(0, 3);

const SYSTEM =
  "You grade a student's spoken answer against a model answer. The transcript comes from speech " +
  'recognition and may contain misspellings or accent-related errors. Judge meaning, not exact wording. ' +
  'Reply with only JSON like {"score": 85}. The score is an integer from 0 to 100.';

async function askModel(model, { question, answer, transcript }) {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(6000),
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + process.env.OPENROUTER_API_KEY,
      'X-Title': 'Yaadkaro'
    },
    body: JSON.stringify({
      model,
      max_tokens: 400,
      temperature: 0,
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `Question: ${question}\nModel answer: ${answer}\nStudent said: ${transcript}` }
      ]
    })
  });
  if (!r.ok) throw new Error(`${model} failed with HTTP ${r.status}`);
  const data = await r.json();
  const text = String((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '');
  const m = text.match(/"score"\s*:\s*(\d+)/) || text.match(/\b(\d{1,3})\b/);
  if (!m) throw new Error(`${model} reply not understood`);
  return Math.max(0, Math.min(100, parseInt(m[1], 10)));
}

async function aiScore(input) {
  let lastError;
  for (const model of models()) {
    try { return await askModel(model, input); }
    catch (e) { lastError = e; console.error(e.message); }
  }
  throw lastError || new Error('no model configured');
}

async function scoreAnswer(body) {
  const { question = '', answer = '', keywords = [], transcript = '' } = body || {};
  if (!transcript.trim()) return { score: 0, rating: 'again', source: 'none' };
  if (hasKey()) {
    try {
      const score = await aiScore({ question, answer, transcript });
      return { score, rating: rate(score), source: 'ai' };
    } catch (e) {
      console.error('AI scoring failed, using keywords:', e.message);
    }
  }
  const score = localScore(answer, keywords, transcript);
  return { score, rating: rate(score), source: 'keywords' };
}

const status = () => ({ ai: hasKey() });

module.exports = { scoreAnswer, status };
