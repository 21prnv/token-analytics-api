const msperday = 86400000;

function daykey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function daterange(start, end) {
  const days = [];
  let t = Date.parse(`${start}T00:00:00Z`);
  const endts = Date.parse(`${end}T00:00:00Z`);
  while (t <= endts) {
    days.push(daykey(t));
    t += msperday;
  }
  return days;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function signedsize(fill) {
  const sz = parseFloat(fill.sz);
  return fill.side === 'B' ? sz : -sz;
}

function applyfill(positions, fill) {
  const coin = fill.coin;
  const q = signedsize(fill);
  const px = parseFloat(fill.px);
  if (!positions[coin]) positions[coin] = { size: 0, entry: 0 };
  const pos = positions[coin];
  const samedirection = pos.size === 0 || (pos.size > 0) === (q > 0);
  if (samedirection) {
    const total = Math.abs(pos.size) + Math.abs(q);
    pos.entry = total > 0 ? (pos.entry * Math.abs(pos.size) + px * Math.abs(q)) / total : px;
    pos.size += q;
  } else if (Math.abs(q) <= Math.abs(pos.size)) {
    pos.size += q;
    if (pos.size === 0) pos.entry = 0;
  } else {
    pos.size += q;
    pos.entry = px;
  }
}

function markpositions(positions, closesbycoin, day) {
  let unrealized = 0;
  let missing = false;
  for (const [coin, pos] of Object.entries(positions)) {
    if (pos.size === 0) continue;
    const closes = closesbycoin[coin];
    const close = closes ? closes[day] : undefined;
    if (close === undefined) {
      missing = true;
      continue;
    }
    unrealized += (close - pos.entry) * pos.size;
  }
  return { unrealized, missing };
}

function buildclosemap(candlesbycoin) {
  const closesbycoin = {};
  for (const [coin, candles] of Object.entries(candlesbycoin)) {
    closesbycoin[coin] = {};
    for (const candle of candles) {
      closesbycoin[coin][daykey(candle.t)] = parseFloat(candle.c);
    }
  }
  return closesbycoin;
}

function computedailypnl({ start, end, fills, funding, candlesbycoin, accountvalue }) {
  const days = daterange(start, end);
  const closesbycoin = buildclosemap(candlesbycoin || {});

  const fillsbyday = {};
  for (const fill of fills) {
    const day = daykey(fill.time);
    if (!fillsbyday[day]) fillsbyday[day] = [];
    fillsbyday[day].push(fill);
  }
  for (const day of Object.keys(fillsbyday)) {
    fillsbyday[day].sort((a, b) => a.time - b.time);
  }

  const fundingbyday = {};
  for (const entry of funding) {
    const day = daykey(entry.time);
    const usdc = parseFloat(entry.delta && entry.delta.usdc);
    if (!Number.isFinite(usdc)) continue;
    fundingbyday[day] = (fundingbyday[day] || 0) + usdc;
  }

  const positions = {};
  let prevunrealized = 0;
  let anymissingcloses = false;
  const daily = [];

  for (const day of days) {
    let realized = 0;
    let fees = 0;
    for (const fill of fillsbyday[day] || []) {
      realized += parseFloat(fill.closedPnl) || 0;
      fees += parseFloat(fill.fee) || 0;
      applyfill(positions, fill);
    }
    const mark = markpositions(positions, closesbycoin, day);
    if (mark.missing) anymissingcloses = true;
    const unrealizedchange = mark.unrealized - prevunrealized;
    prevunrealized = mark.unrealized;
    const fundingamount = fundingbyday[day] || 0;
    const net = realized + unrealizedchange - fees + fundingamount;
    daily.push({
      date: day,
      realized_pnl_usd: round2(realized),
      unrealized_pnl_usd: round2(unrealizedchange),
      fees_usd: round2(fees),
      funding_usd: round2(fundingamount),
      net_pnl_usd: round2(net)
    });
  }

  const totalnet = daily.reduce((s, d) => s + d.net_pnl_usd, 0);
  const baseequity = Number.isFinite(accountvalue) ? accountvalue - totalnet : null;
  let running = baseequity;
  for (const day of daily) {
    if (running === null) {
      day.equity_usd = null;
    } else {
      running += day.net_pnl_usd;
      day.equity_usd = round2(running);
    }
  }

  const summary = {
    total_realized_usd: round2(daily.reduce((s, d) => s + d.realized_pnl_usd, 0)),
    total_unrealized_usd: round2(daily.reduce((s, d) => s + d.unrealized_pnl_usd, 0)),
    total_fees_usd: round2(daily.reduce((s, d) => s + d.fees_usd, 0)),
    total_funding_usd: round2(daily.reduce((s, d) => s + d.funding_usd, 0)),
    net_pnl_usd: round2(totalnet)
  };

  return { daily, summary, anymissingcloses };
}

module.exports = { computedailypnl, daterange, daykey, applyfill, round2 };
