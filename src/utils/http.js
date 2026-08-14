const { apierror } = require('./errors');

async function fetchjson(url, options = {}, label = 'upstream') {
  const timeoutms = options.timeoutms || 15000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutms);

  let response;
  try {
    response = await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new apierror(504, `${label} request timed out`);
    }
    throw new apierror(502, `${label} request failed`, err.message);
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 404) {
    throw new apierror(404, `${label} resource not found`);
  }
  if (response.status === 429) {
    throw new apierror(429, `${label} rate limit exceeded, try again later`);
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new apierror(502, `${label} returned status ${response.status}`, text.slice(0, 500));
  }

  try {
    return await response.json();
  } catch (err) {
    throw new apierror(502, `${label} returned invalid json`);
  }
}

module.exports = { fetchjson };
