const config = require('../config');
const { fetchjson } = require('../utils/http');

function headers() {
  const h = { accept: 'application/json' };
  if (config.coingecko.apikey) {
    const headername = config.coingecko.baseurl.includes('pro-api')
      ? 'x-cg-pro-api-key'
      : 'x-cg-demo-api-key';
    h[headername] = config.coingecko.apikey;
  }
  return h;
}

async function getcoin(id) {
  const url = `${config.coingecko.baseurl}/coins/${encodeURIComponent(id)}` +
    '?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false';
  return fetchjson(url, { headers: headers() }, 'coingecko');
}

async function getmarketchart(id, vscurrency, days) {
  const url = `${config.coingecko.baseurl}/coins/${encodeURIComponent(id)}/market_chart` +
    `?vs_currency=${encodeURIComponent(vscurrency)}&days=${days}`;
  return fetchjson(url, { headers: headers() }, 'coingecko');
}

function summarizehistory(chart) {
  const prices = (chart && chart.prices) || [];
  if (prices.length < 2) return null;
  const values = prices.map((p) => p[1]);
  const first = values[0];
  const last = values[values.length - 1];
  return {
    period_start_price: first,
    period_end_price: last,
    period_high: Math.max(...values),
    period_low: Math.min(...values),
    period_change_pct: first ? ((last - first) / first) * 100 : null
  };
}

module.exports = { getcoin, getmarketchart, summarizehistory };
