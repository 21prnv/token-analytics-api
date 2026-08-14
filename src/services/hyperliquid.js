const config = require('../config');
const { fetchjson } = require('../utils/http');

async function inforequest(body, timeoutms = 20000) {
  const url = `${config.hyperliquid.baseurl}/info`;
  return fetchjson(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    timeoutms
  }, 'hyperliquid');
}

async function getfills(wallet, starttime, endtime) {
  const fills = [];
  let cursor = starttime;
  for (let page = 0; page < 20; page++) {
    const batch = await inforequest({
      type: 'userFillsByTime',
      user: wallet,
      startTime: cursor,
      endTime: endtime
    });
    if (!Array.isArray(batch) || batch.length === 0) break;
    fills.push(...batch);
    if (batch.length < 2000) break;
    cursor = batch[batch.length - 1].time + 1;
  }
  return fills;
}

async function getfunding(wallet, starttime, endtime) {
  const entries = await inforequest({
    type: 'userFunding',
    user: wallet,
    startTime: starttime,
    endTime: endtime
  });
  return Array.isArray(entries) ? entries : [];
}

async function getstate(wallet) {
  return inforequest({ type: 'clearinghouseState', user: wallet });
}

async function getdailycandles(coin, starttime, endtime) {
  const candles = await inforequest({
    type: 'candleSnapshot',
    req: { coin, interval: '1d', startTime: starttime, endTime: endtime }
  });
  return Array.isArray(candles) ? candles : [];
}

module.exports = { getfills, getfunding, getstate, getdailycandles };
