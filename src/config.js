require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  coingecko: {
    baseurl: process.env.COINGECKO_BASE_URL || 'https://api.coingecko.com/api/v3',
    apikey: process.env.COINGECKO_API_KEY || ''
  },
  ai: {
    provider: process.env.AI_PROVIDER || 'openai',
    baseurl: process.env.AI_BASE_URL || 'https://api.openai.com/v1',
    apikey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || 'gpt-4o-mini',
    timeoutms: parseInt(process.env.AI_TIMEOUT_MS || '30000', 10)
  },
  hyperliquid: {
    baseurl: process.env.HYPERLIQUID_BASE_URL || 'https://api.hyperliquid.xyz',
    maxrangedays: parseInt(process.env.HYPERLIQUID_MAX_RANGE_DAYS || '90', 10)
  }
};

module.exports = config;
