# token analytics api

node.js/express backend with two apis:

1. **token insight** - fetches token market data from coingecko, builds a structured prompt, calls an ai model, and returns a validated json insight.
2. **hyperliquid wallet daily pnl** - fetches a wallet's fills, funding and account state from hyperliquid and computes daily realized/unrealized pnl, fees, funding and equity.

# working screenshot
<img width="1072" height="189" alt="image" src="https://github.com/user-attachments/assets/7c93f5a9-dc52-479e-9a61-5f5b81cc7fb7" />

## setup

### 1. environment variables

```bash
cp .env.example .env
```

edit `.env` and fill in your ai key (see [ai setup](#ai-setup) below). everything else works out of the box with no keys.

coingecko works without a key on the free tier. if you have a key:

- **demo key**: just set `COINGECKO_API_KEY`, keep the default base url
- **pro key**: set `COINGECKO_API_KEY` and `COINGECKO_BASE_URL=https://pro-api.coingecko.com/api/v3`

the correct auth header (`x-cg-demo-api-key` or `x-cg-pro-api-key`) is chosen automatically from the base url.

### 2a. run with docker (preferred)

```bash
docker compose up --build
```

### 2b. run locally

```bash
npm install
npm start
```

the server listens on `http://localhost:3000` (configurable via `PORT`).

### run tests

```bash
npm test
```

uses the built in node test runner, no extra dependencies.

## ai setup

the token insight endpoint calls any **openai compatible** chat completions api. configure it in `.env`:

| variable | description |
|---|---|
| `AI_PROVIDER` | label reported in the response, e.g. `openai`, `groq`, `huggingface` |
| `AI_BASE_URL` | base url of the openai compatible api |
| `AI_API_KEY` | your api key (never committed, `.env` is gitignored) |
| `AI_MODEL` | model id to use |

tested combinations:

| provider | AI_BASE_URL | AI_MODEL |
|---|---|---|
| openai | `https://api.openai.com/v1` | `gpt-4o-mini` |
| groq (free tier) | `https://api.groq.com/openai/v1` | `llama-3.1-8b-instant` |
| hugging face | `https://router.huggingface.co/v1` | `meta-llama/Llama-3.1-8B-Instruct` |

if `AI_API_KEY` is left empty the endpoint still works: it returns a rule based insight derived from the 24h price change and reports `"provider": "fallback"` so the rest of the flow can be tested without a key.

the ai response is parsed and validated: it must be a json object with a non empty `reasoning` string and a `sentiment` of `Bullish`, `Bearish` or `Neutral`. code fences and surrounding prose are stripped. invalid responses are retried once, then a `502` is returned.

## api reference

### POST /api/token/:id/insight

`:id` is the coingecko token id, e.g. `bitcoin`, `chainlink`.

optional body:

```json
{
  "vs_currency": "usd",
  "history_days": 30
}
```

`history_days` (1-365) additionally fetches the market chart and includes a summary of the period in the prompt and response.

example:

```bash
curl -X POST http://localhost:3000/api/token/chainlink/insight \
  -H "content-type: application/json" \
  -d '{"vs_currency": "usd", "history_days": 30}'
```

response:

```json
{
  "source": "coingecko",
  "token": {
    "id": "chainlink",
    "symbol": "link",
    "name": "Chainlink",
    "market_data": {
      "current_price_usd": 7.23,
      "market_cap_usd": 3500000000,
      "total_volume_usd": 120000000,
      "price_change_percentage_24h": -1.2
    }
  },
  "insight": {
    "reasoning": "generic market comment",
    "sentiment": "Neutral"
  },
  "model": { "provider": "openai", "model": "gpt-4o-mini" }
}
```

### GET /api/hyperliquid/:wallet/pnl?start=YYYY-MM-DD&end=YYYY-MM-DD

`:wallet` is a 0x prefixed evm address. `start` and `end` are inclusive utc dates, maximum range 90 days (configurable).

example:

```bash
curl "http://localhost:3000/api/hyperliquid/0xYOURWALLET/pnl?start=2025-08-01&end=2025-08-07"
```

response shape:

```json
{
  "wallet": "0x...",
  "start": "2025-08-01",
  "end": "2025-08-03",
  "daily": [
    {
      "date": "2025-08-01",
      "realized_pnl_usd": 120.5,
      "unrealized_pnl_usd": -15.3,
      "fees_usd": 2.1,
      "funding_usd": -0.5,
      "net_pnl_usd": 102.6,
      "equity_usd": 10102.6
    }
  ],
  "summary": {
    "total_realized_usd": 120.5,
    "total_unrealized_usd": -15.3,
    "total_fees_usd": 2.1,
    "total_funding_usd": -0.5,
    "net_pnl_usd": 102.6
  },
  "diagnostics": {
    "data_source": "hyperliquid_api",
    "last_api_call": "2025-09-22T12:00:00Z",
    "fills_count": 12,
    "funding_events_count": 4,
    "notes": "..."
  }
}
```

#### pnl methodology

- **realized pnl**: sum of `closedPnl` from fills (`userFillsByTime`), bucketed by utc day.
- **fees**: sum of fill fees per day.
- **funding**: sum of `userFunding` usdc deltas per day (positive means received).
- **unrealized pnl**: positions are reconstructed from fills within the range and marked to each day's close price (`candleSnapshot`, 1d interval). the reported daily value is the **change** in mark to market value during that day, so daily values are additive and `net = realized + unrealized - fees + funding` holds without double counting.
- **equity**: approximated by anchoring the current account value (`clearinghouseState`) to the end of the range and walking daily net pnl. reported as `null` if account state is unavailable.

known limitations (also surfaced in `diagnostics.notes`):

- positions opened before `start` are not part of the unrealized calculation, since hyperliquid does not expose historical position snapshots.
- equity is an approximation and ignores deposits/withdrawals within the range.

### GET /health

returns `{"status": "ok"}`.

## error handling

- `400` invalid input (bad wallet address, bad dates, bad token id, unsupported currency, range too large)
- `404` unknown coingecko token id
- `429` upstream rate limit hit
- `502` upstream error or unparseable ai response (after one retry)
- `504` upstream timeout

a wallet with no hyperliquid activity returns a valid response with zeroed days and an explanatory note.

## postman

import `postman_collection.json`. it contains requests for both endpoints plus the health check, with a `baseUrl` variable defaulting to `http://localhost:3000`.

## project structure

```
src/
  server.js            entry point
  app.js               express app and middleware
  config.js            env configuration
  routes/
    token.js           POST /api/token/:id/insight
    hyperliquid.js     GET /api/hyperliquid/:wallet/pnl
  services/
    coingecko.js       coingecko client
    ai.js              prompt building, ai call, response validation, fallback
    hyperliquid.js     hyperliquid info api client
    pnl.js             pure daily pnl computation (unit tested)
  utils/
    http.js            fetch wrapper with timeouts and error mapping
    errors.js          api error type and express error handlers
test/
  pnl.test.js          pnl bucketing, position tracking, equity
  ai.test.js           prompt building and ai response parsing/validation
```
