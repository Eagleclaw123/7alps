// The admin-configured shipping charge for a given items total. Orders strictly
// above `freeShippingAbove` ship free; null means there is no free shipping.
exports.calculateShippingFee = (itemsTotal, { shippingFee, freeShippingAbove }) => {
  const isFree = freeShippingAbove !== null && itemsTotal > freeShippingAbove;
  return isFree ? 0 : shippingFee;
};
