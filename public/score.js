/* Scoring shared by browser and server. Fuzzy keyword matching, so accent-related
   spelling errors in a transcript (e.g. "mitokondria") don't lower the score. */
(function (root) {
  const STOP = new Set('a an the is are was were of to in on and or it its this that for with as by at from be has have had which'.split(' '));
  const norm = s => (s || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

  function sim(a, b) {
    if (a === b) return 1;
    const m = a.length, n = b.length;
    if (!m || !n) return 0;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return 1 - prev[n] / Math.max(m, n);
  }

  const has = (words, w) => words.some(x => sim(x, w) >= (w.length < 5 ? 0.99 : 0.7));

  function localScore(modelAnswer, keywords, transcript) {
    const said = norm(transcript);
    if (!said.length) return 0;
    const need = norm(modelAnswer).filter(w => !STOP.has(w));
    const kws = (keywords || []).map(k => norm(k).join(' ')).filter(Boolean);
    const recall = need.length ? need.filter(w => has(said, w)).length / need.length : 0;
    const kwHit = kws.length
      ? kws.filter(k => k.split(' ').every(w => has(said, w))).length / kws.length
      : recall;
    return Math.min(100, Math.round((kwHit * 0.6 + recall * 0.4) * 125));
  }

  const rate = s => (s >= 90 ? 'easy' : s >= 70 ? 'good' : s >= 40 ? 'hard' : 'again');
  const api = { localScore, rate, norm, sim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Score = api;
})(typeof window !== 'undefined' ? window : globalThis);
