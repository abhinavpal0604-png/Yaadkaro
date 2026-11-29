// Shared by server.js (Docker) and api/*.js (Vercel serverless).
const { localScore, rate } = require('../public/score.js');

const hasKey = () => !!process.env.ANTHROPIC_API_KEY;

async function aiScore({ question, answer, transcript }) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
      max_tokens: 40,
      system:
        'You grade a student\'s spoken answer against a model answer. The transcript comes from speech ' +
        'recognition and may contain misspellings, Hindi, or Hinglish. Judge meaning, not exact wording. ' +
        'Reply with only JSON like {"score": 0-100}.',
      messages: [{
        role: 'user',
        content: `Question: ${question}\nModel answer: ${answer}\nStudent said: ${transcript}`
      }]
    })
  });
  if (!r.ok) throw new Error('AI request failed: ' + r.status);
  const data = await r.json();
  const m = ((data.content && data.content[0] && data.content[0].text) || '').match(/"score"\s*:\s*(\d+)/);
  if (!m) throw new Error('AI reply not understood');
  return Math.max(0, Math.min(100, parseInt(m[1], 10)));
}

async function scoreAnswer(body) {
  const { question = '', answer = '', keywords = [], transcript = '' } = body || {};
  if (!transcript.trim()) return { score: 0, rating: 'again', source: 'none' };
  if (hasKey()) {
    try {
      const score = await aiScore({ question, answer, transcript });
      return { score, rating: rate(score), source: 'ai' };
    } catch (e) {
      console.error(e.message);
    }
  }
  const score = localScore(answer, keywords, transcript);
  return { score, rating: rate(score), source: 'keywords' };
}

const status = () => ({ ai: hasKey() });

module.exports = { scoreAnswer, status };
