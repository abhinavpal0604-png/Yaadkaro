const { scoreAnswer } = require('../lib/api');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  res.status(200).json(await scoreAnswer(req.body || {}));
};
