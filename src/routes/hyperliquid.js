const express = require('express');
const config = require('../config');
const hyperliquid = require('../services/hyperliquid');
const { computedailypnl } = require('../services/pnl');
const { apierror } = require('../utils/errors');

const router = express.Router();

const msperday = 86400000;

function parsedate(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) {
    throw new apierror(400, `${label} must be a date in YYYY-MM-DD format`);
  }
  const ts = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(ts)) {
    throw new apierror(400, `${label} is not a valid date`);
  }
  return ts;
}

router.get('/:wallet/pnl', async (req, res, next) => {
  try {
    const wallet = String(req.params.wallet || '').trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(wallet)) {
      throw new apierror(400, 'invalid wallet address, expected a 0x prefixed 40 hex character address');
    }

    const { start, end } = req.query;
    const startts = parsedate(start, 'start');
    const endts = parsedate(end, 'end');
    if (startts > endts) {
      throw new apierror(400, 'start must be on or before end');
    }
    const rangedays = Math.floor((endts - startts) / msperday) + 1;
    if (rangedays > config.hyperliquid.maxrangedays) {
      throw new apierror(400, `date range too large, maximum is ${config.hyperliquid.maxrangedays} days`);
    }
    const rangestart = startts;
    const rangeend = endts + msperday - 1;

    const [fills, funding, state] = await Promise.all([
      hyperliquid.getfills(wallet, rangestart, rangeend),
      hyperliquid.getfunding(wallet, rangestart, rangeend),
      hyperliquid.getstate(wallet).catch(() => null)
    ]);

    const coins = [...new Set(fills.map((f) => f.coin))];
    const candlesbycoin = {};
    await Promise.all(coins.map(async (coin) => {
      try {
        candlesbycoin[coin] = await hyperliquid.getdailycandles(coin, rangestart, rangeend);
      } catch (err) {
        candlesbycoin[coin] = [];
      }
    }));

    const accountvalue = state && state.marginSummary
      ? parseFloat(state.marginSummary.accountValue)
      : NaN;

    const { daily, summary, anymissingcloses } = computedailypnl({
      start,
      end,
      fills,
      funding,
      candlesbycoin,
      accountvalue
    });

    const notes = [
      'realized pnl and fees come from fills, funding from funding payments, all bucketed by utc day.',
      'unrealized pnl is the daily change in mark to market value of positions opened within the range, marked at daily close prices.',
      'positions opened before the start date are not included in unrealized pnl.',
      'equity is approximated from the current account value minus net pnl accrued after each day.'
    ];
    if (!fills.length && !funding.length) {
      notes.push('no activity found for this wallet in the requested range.');
    }
    if (anymissingcloses) {
      notes.push('some daily close prices were unavailable, those positions were skipped for that day.');
    }
    if (!Number.isFinite(accountvalue)) {
      notes.push('account state unavailable, equity_usd is null.');
    }

    res.json({
      wallet,
      start,
      end,
      daily,
      summary,
      diagnostics: {
        data_source: 'hyperliquid_api',
        last_api_call: new Date().toISOString(),
        fills_count: fills.length,
        funding_events_count: funding.length,
        notes: notes.join(' ')
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
