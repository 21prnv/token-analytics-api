const express = require('express');
const coingecko = require('../services/coingecko');
const ai = require('../services/ai');
const { apierror } = require('../utils/errors');

const router = express.Router();

router.post('/:id/insight', async (req, res, next) => {
  try {
    const id = String(req.params.id || '').trim().toLowerCase();
    if (!/^[a-z0-9-]+$/.test(id)) {
      throw new apierror(400, 'invalid token id');
    }

    const body = req.body || {};
    const vscurrency = String(body.vs_currency || 'usd').trim().toLowerCase();
    if (!/^[a-z]{2,10}$/.test(vscurrency)) {
      throw new apierror(400, 'invalid vs_currency');
    }
    let historydays = null;
    if (body.history_days !== undefined && body.history_days !== null) {
      historydays = Number(body.history_days);
      if (!Number.isInteger(historydays) || historydays < 1 || historydays > 365) {
        throw new apierror(400, 'history_days must be an integer between 1 and 365');
      }
    }

    const coin = await coingecko.getcoin(id);
    const md = coin.market_data;
    if (!md) {
      throw new apierror(502, 'coingecko response missing market data');
    }
    const pick = (obj) => (obj && obj[vscurrency] !== undefined ? obj[vscurrency] : null);
    if (pick(md.current_price) === null) {
      throw new apierror(400, `vs_currency "${vscurrency}" not supported by coingecko for this token`);
    }

    const token = {
      id: coin.id,
      symbol: coin.symbol,
      name: coin.name,
      market_data: {
        [`current_price_${vscurrency}`]: pick(md.current_price),
        [`market_cap_${vscurrency}`]: pick(md.market_cap),
        [`total_volume_${vscurrency}`]: pick(md.total_volume),
        price_change_percentage_24h: md.price_change_percentage_24h ?? null
      }
    };

    let historysummary = null;
    if (historydays) {
      const chart = await coingecko.getmarketchart(id, vscurrency, historydays);
      historysummary = coingecko.summarizehistory(chart);
    }

    const result = await ai.getinsight(token, historysummary, vscurrency);

    const response = {
      source: 'coingecko',
      token,
      insight: result.insight,
      model: result.model
    };
    if (historysummary) {
      response.history = { days: historydays, ...historysummary };
    }
    res.json(response);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
