const express = require('express');
const tokenroutes = require('./routes/token');
const hyperliquidroutes = require('./routes/hyperliquid');
const { errorhandler, notfoundhandler } = require('./utils/errors');

const app = express();

app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/token', tokenroutes);
app.use('/api/hyperliquid', hyperliquidroutes);

app.use(notfoundhandler);
app.use(errorhandler);

module.exports = app;
