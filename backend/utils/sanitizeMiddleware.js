const sanitizeHtml = require('sanitize-html');

// Strip MongoDB operator keys ($...) from an object recursively
const stripMongoOperators = (obj) => {
  if (typeof obj !== 'object' || obj === null) return obj;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$')) {
      delete obj[key];
    } else {
      obj[key] = stripMongoOperators(obj[key]);
    }
  }
  return obj;
};

// Existing password hashes were created from the fully escaped value, so these
// keep that behaviour — changing it would lock out anyone with "&" in theirs.
const PASSWORD_FIELDS = ['password', 'passwordConfirm', 'currentPassword', 'newPassword', 'confirmPassword'];

// Strip HTML tags from strings recursively. sanitize-html also escapes "&",
// which would store "Salt & Pepper" as "Salt &amp; Pepper" (and break image
// URLs with query strings), so that one entity is turned back.
const stripXSS = (data, field) => {
  if (typeof data === 'string') {
    const clean = sanitizeHtml(data, { allowedTags: [], allowedAttributes: {} });
    return PASSWORD_FIELDS.includes(field) ? clean : clean.replace(/&amp;/g, '&');
  }
  if (typeof data === 'object' && data !== null) {
    for (const key in data) {
      data[key] = stripXSS(data[key], key);
    }
  }
  return data;
};

// Only sanitize req.body — req.query is read-only in Express 5
const sanitizeMiddleware = (req, res, next) => {
  if (req.body) {
    stripMongoOperators(req.body);
    stripXSS(req.body);
  }
  next();
};

module.exports = sanitizeMiddleware;
