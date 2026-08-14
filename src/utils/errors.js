class apierror extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function errorhandler(err, req, res, next) {
  if (err instanceof apierror) {
    const body = { error: err.message };
    if (err.details) body.details = err.details;
    return res.status(err.status).json(body);
  }
  console.error(err);
  return res.status(500).json({ error: 'internal server error' });
}

function notfoundhandler(req, res) {
  res.status(404).json({ error: 'route not found' });
}

module.exports = { apierror, errorhandler, notfoundhandler };
