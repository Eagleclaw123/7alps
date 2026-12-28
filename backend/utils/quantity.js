const AppError = require('./appError');

// Returns the quantity as a positive whole number or throws. Client-supplied
// quantities must go through this: a negative one would lower an order's total
// and add stock instead of removing it.
exports.parseQuantity = (value) => {
  const quantity = Number(value);
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new AppError('Quantity must be a whole number of at least 1', 400);
  }
  return quantity;
};
