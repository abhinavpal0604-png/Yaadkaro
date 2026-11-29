const { status } = require('../lib/api');
module.exports = (req, res) => res.status(200).json(status());
