const config = require('../config');
const { fetchjson } = require('../utils/http');
const { apierror } = require('../utils/errors');

const validsentiments = ['bullish', 'bearish', 'neutral'];

function buildprompt(token, historysummary, vscurrency) {
  const lines = [
    'you are a crypto market analyst. analyze the following token data and respond with json only.',
    '',
    `token: ${token.name} (${token.symbol})`,
    `currency: ${vscurrency}`,
    `current price: ${token.market_data[`current_price_${vscurrency}`]}`,
    `market cap: ${token.market_data[`market_cap_${vscurrency}`]}`,
    `24h volume: ${token.market_data[`total_volume_${vscurrency}`]}`,
    `24h price change: ${token.market_data.price_change_percentage_24h}%`
  ];
  if (historysummary) {
    lines.push(
      `period start price: ${historysummary.period_start_price}`,
      `period end price: ${historysummary.period_end_price}`,
      `period high: ${historysummary.period_high}`,
      `period low: ${historysummary.period_low}`,
      `period change: ${historysummary.period_change_pct}%`
    );
  }
  lines.push(
    '',
    'respond with a single json object and nothing else, using exactly this schema:',
    '{"reasoning": "<2-3 sentence market commentary>", "sentiment": "<Bullish|Bearish|Neutral>"}'
  );
  return lines.join('\n');
}

function parseinsight(raw) {
  let text = String(raw).trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) text = fence[1].trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  let parsed;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch (err) {
    return null;
  }
  if (typeof parsed.reasoning !== 'string' || !parsed.reasoning.trim()) return null;
  if (typeof parsed.sentiment !== 'string') return null;
  const sentiment = parsed.sentiment.trim().toLowerCase();
  if (!validsentiments.includes(sentiment)) return null;
  return {
    reasoning: parsed.reasoning.trim(),
    sentiment: sentiment.charAt(0).toUpperCase() + sentiment.slice(1)
  };
}

async function callmodel(prompt) {
  const url = `${config.ai.baseurl.replace(/\/$/, '')}/chat/completions`;
  const body = {
    model: config.ai.model,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.3
  };
  const data = await fetchjson(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.ai.apikey}`
    },
    body: JSON.stringify(body),
    timeoutms: config.ai.timeoutms
  }, 'ai provider');
  const content = data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : null;
  if (!content) throw new apierror(502, 'ai provider returned an empty response');
  return content;
}

function fallbackinsight(token) {
  const change = token.market_data.price_change_percentage_24h;
  let sentiment = 'Neutral';
  if (typeof change === 'number' && change > 3) sentiment = 'Bullish';
  if (typeof change === 'number' && change < -3) sentiment = 'Bearish';
  return {
    insight: {
      reasoning: `${token.name} moved ${change != null ? change.toFixed(2) : 'n/a'}% in the last 24h. ` +
        'no ai provider is configured, so this is a rule based summary derived from the 24h price change.',
      sentiment
    },
    model: { provider: 'fallback', model: 'rule-based' }
  };
}

async function getinsight(token, historysummary, vscurrency) {
  if (!config.ai.apikey) {
    return fallbackinsight(token);
  }
  const prompt = buildprompt(token, historysummary, vscurrency);
  let lasterror;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await callmodel(prompt);
      const insight = parseinsight(raw);
      if (insight) {
        return {
          insight,
          model: { provider: config.ai.provider, model: config.ai.model }
        };
      }
      lasterror = new apierror(502, 'ai response was not valid json matching the expected schema');
    } catch (err) {
      lasterror = err;
    }
  }
  throw lasterror;
}

module.exports = { getinsight, buildprompt, parseinsight, fallbackinsight };
