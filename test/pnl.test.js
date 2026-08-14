const test = require('node:test');
const assert = require('node:assert');
const { computedailypnl, daterange, applyfill, round2 } = require('../src/services/pnl');

const day1 = Date.parse('2025-08-01T10:00:00Z');
const day2 = Date.parse('2025-08-02T10:00:00Z');

test('daterange returns inclusive utc days', () => {
  assert.deepStrictEqual(daterange('2025-08-01', '2025-08-03'), [
    '2025-08-01',
    '2025-08-02',
    '2025-08-03'
  ]);
});

test('applyfill accumulates, reduces and flips positions', () => {
  const positions = {};
  applyfill(positions, { coin: 'ETH', side: 'B', sz: '2', px: '100' });
  assert.strictEqual(positions.ETH.size, 2);
  assert.strictEqual(positions.ETH.entry, 100);

  applyfill(positions, { coin: 'ETH', side: 'B', sz: '2', px: '200' });
  assert.strictEqual(positions.ETH.size, 4);
  assert.strictEqual(positions.ETH.entry, 150);

  applyfill(positions, { coin: 'ETH', side: 'A', sz: '3', px: '180' });
  assert.strictEqual(positions.ETH.size, 1);
  assert.strictEqual(positions.ETH.entry, 150);

  applyfill(positions, { coin: 'ETH', side: 'A', sz: '2', px: '170' });
  assert.strictEqual(positions.ETH.size, -1);
  assert.strictEqual(positions.ETH.entry, 170);
});

test('computedailypnl buckets realized pnl, fees and funding by day', () => {
  const fills = [
    { coin: 'ETH', side: 'B', sz: '1', px: '100', closedPnl: '0', fee: '1.5', time: day1 },
    { coin: 'ETH', side: 'A', sz: '1', px: '120', closedPnl: '20', fee: '0.5', time: day2 }
  ];
  const funding = [
    { time: day1, delta: { usdc: '-0.4' } },
    { time: day2, delta: { usdc: '0.1' } }
  ];
  const candlesbycoin = {
    ETH: [
      { t: Date.parse('2025-08-01T00:00:00Z'), c: '110' },
      { t: Date.parse('2025-08-02T00:00:00Z'), c: '115' }
    ]
  };

  const { daily, summary } = computedailypnl({
    start: '2025-08-01',
    end: '2025-08-02',
    fills,
    funding,
    candlesbycoin,
    accountvalue: NaN
  });

  assert.strictEqual(daily.length, 2);

  assert.strictEqual(daily[0].realized_pnl_usd, 0);
  assert.strictEqual(daily[0].unrealized_pnl_usd, 10);
  assert.strictEqual(daily[0].fees_usd, 1.5);
  assert.strictEqual(daily[0].funding_usd, -0.4);
  assert.strictEqual(daily[0].net_pnl_usd, round2(0 + 10 - 1.5 - 0.4));

  assert.strictEqual(daily[1].realized_pnl_usd, 20);
  assert.strictEqual(daily[1].unrealized_pnl_usd, -10);
  assert.strictEqual(daily[1].fees_usd, 0.5);
  assert.strictEqual(daily[1].funding_usd, 0.1);
  assert.strictEqual(daily[1].net_pnl_usd, round2(20 - 10 - 0.5 + 0.1));

  assert.strictEqual(summary.total_realized_usd, 20);
  assert.strictEqual(summary.total_fees_usd, 2);
  assert.strictEqual(summary.total_funding_usd, -0.3);
  assert.strictEqual(summary.net_pnl_usd, round2(daily[0].net_pnl_usd + daily[1].net_pnl_usd));
});

test('computedailypnl derives equity from account value', () => {
  const fills = [
    { coin: 'ETH', side: 'A', sz: '1', px: '120', closedPnl: '50', fee: '0', time: day1 }
  ];
  const { daily } = computedailypnl({
    start: '2025-08-01',
    end: '2025-08-01',
    fills,
    funding: [],
    candlesbycoin: {
      ETH: [{ t: Date.parse('2025-08-01T00:00:00Z'), c: '120' }]
    },
    accountvalue: 1050
  });
  assert.strictEqual(daily[0].equity_usd, 1050);
});

test('computedailypnl handles empty activity', () => {
  const { daily, summary } = computedailypnl({
    start: '2025-08-01',
    end: '2025-08-02',
    fills: [],
    funding: [],
    candlesbycoin: {},
    accountvalue: NaN
  });
  assert.strictEqual(daily.length, 2);
  assert.strictEqual(summary.net_pnl_usd, 0);
  assert.strictEqual(daily[0].equity_usd, null);
});
