const test = require('node:test');
const assert = require('node:assert');
const { parseinsight, fallbackinsight, buildprompt } = require('../src/services/ai');

test('parseinsight accepts a clean json object', () => {
  const result = parseinsight('{"reasoning": "steady volume", "sentiment": "Neutral"}');
  assert.deepStrictEqual(result, { reasoning: 'steady volume', sentiment: 'Neutral' });
});

test('parseinsight strips markdown code fences', () => {
  const raw = '```json\n{"reasoning": "strong uptrend", "sentiment": "bullish"}\n```';
  const result = parseinsight(raw);
  assert.deepStrictEqual(result, { reasoning: 'strong uptrend', sentiment: 'Bullish' });
});

test('parseinsight extracts json embedded in prose', () => {
  const raw = 'here is my analysis: {"reasoning": "declining volume", "sentiment": "BEARISH"} hope that helps';
  const result = parseinsight(raw);
  assert.strictEqual(result.sentiment, 'Bearish');
});

test('parseinsight rejects invalid payloads', () => {
  assert.strictEqual(parseinsight('not json at all'), null);
  assert.strictEqual(parseinsight('{"reasoning": "x", "sentiment": "confused"}'), null);
  assert.strictEqual(parseinsight('{"sentiment": "Neutral"}'), null);
});

test('fallbackinsight maps 24h change to sentiment', () => {
  const maketoken = (change) => ({
    name: 'testcoin',
    market_data: { price_change_percentage_24h: change }
  });
  assert.strictEqual(fallbackinsight(maketoken(5)).insight.sentiment, 'Bullish');
  assert.strictEqual(fallbackinsight(maketoken(-5)).insight.sentiment, 'Bearish');
  assert.strictEqual(fallbackinsight(maketoken(0.5)).insight.sentiment, 'Neutral');
  assert.strictEqual(fallbackinsight(maketoken(0)).model.provider, 'fallback');
});

test('buildprompt includes token and history data', () => {
  const token = {
    id: 'chainlink',
    symbol: 'link',
    name: 'Chainlink',
    market_data: {
      current_price_usd: 7.23,
      market_cap_usd: 3500000000,
      total_volume_usd: 120000000,
      price_change_percentage_24h: -1.2
    }
  };
  const history = {
    period_start_price: 6.5,
    period_end_price: 7.23,
    period_high: 7.5,
    period_low: 6.1,
    period_change_pct: 11.2
  };
  const prompt = buildprompt(token, history, 'usd');
  assert.ok(prompt.includes('Chainlink'));
  assert.ok(prompt.includes('7.23'));
  assert.ok(prompt.includes('period high: 7.5'));
  assert.ok(prompt.includes('"sentiment"'));
});
