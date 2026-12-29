const crypto = require('crypto');
const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const Order = require('../models/orderModel');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');
const {
  buildOrderFromCart,
  buildOrderFromItems,
  calculateItemsTotal,
  priceOrder,
} = require('./orderController');
const { assertStateServiceable } = require('../utils/serviceability');

const REQUIRED_ADDRESS_FIELDS = ['name', 'phone', 'line1', 'city', 'state', 'pincode'];

const getRazorpayInstance = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    throw new AppError(
      'Online payments are not configured yet. Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to the server .env, or choose Cash on Delivery.',
      503,
    );
  }

  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
};

// The Razorpay SDK rejects with a plain object rather than an Error, so turn
// it into something the global error handler can show.
const callRazorpay = async (request) => {
  try {
    return await request();
  } catch (err) {
    console.error('Razorpay error:', err?.error?.description || err?.message || err);
    throw new AppError('Could not reach the payment provider. Please try again.', 502);
  }
};

// POST /api/v1/customer/payments/razorpay-order
// Creates a Razorpay order sized to the customer's current cart total, UNLESS
// an explicit `items` array is provided (Buy Now) — then it's sized to just
// those items instead, and the cart is never read. Does not touch stock or
// create our own Order yet — that only happens once the payment is verified
// (see verifyRazorpayPayment below), matching how COD only creates the Order
// at the point of a confirmed action.
exports.createRazorpayOrder = catchAsync(async (req, res, next) => {
  const { items, shippingAddress, couponCode } = req.body;

  if (!shippingAddress || REQUIRED_ADDRESS_FIELDS.some((field) => !shippingAddress[field])) {
    return next(new AppError(`Please provide a complete shipping address (${REQUIRED_ADDRESS_FIELDS.join(', ')})`, 400));
  }

  // Checked here — before a Razorpay order (and any charge) is even created —
  // so a customer outside the serviceable area is turned away before paying,
  // not after. Re-checked again in verifyRazorpayPayment below as a guard
  // against the admin's allow-list changing in the few seconds in between.
  await assertStateServiceable(shippingAddress.state);

  // The coupon is re-validated in verifyRazorpayPayment too; pricing here
  // decides how much the customer is charged.
  const itemsTotal = await calculateItemsTotal(req.customer._id, items);
  const { totalAmount, shippingFee } = await priceOrder({ customerId: req.customer._id, itemsTotal, couponCode });

  const razorpay = getRazorpayInstance();
  const razorpayOrder = await callRazorpay(() =>
    razorpay.orders.create({
      amount: Math.round(totalAmount * 100), // paise
      currency: 'INR',
      // Razorpay caps `receipt` at 40 chars — keep it short but still traceable.
      receipt: `c_${req.customer._id.toString().slice(-10)}_${Date.now()}`,
      // Checked again in verifyRazorpayPayment.
      notes: { customerId: req.customer._id.toString(), shippingFee: String(shippingFee) },
    }),
  );

  res.status(200).json({
    status: 'success',
    data: {
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
    },
  });
});

// POST /api/v1/customer/payments/razorpay-verify
// Verifies the payment signature Razorpay's checkout returns, then creates the
// real Order (decrementing stock, clearing the cart) exactly like the COD path.
exports.verifyRazorpayPayment = catchAsync(async (req, res, next) => {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature, shippingAddress, items, couponCode } = req.body;

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return next(new AppError('Missing payment verification details', 400));
  }

  if (!shippingAddress || REQUIRED_ADDRESS_FIELDS.some((field) => !shippingAddress[field])) {
    return next(new AppError(`Please provide a complete shipping address (${REQUIRED_ADDRESS_FIELDS.join(', ')})`, 400));
  }

  await assertStateServiceable(shippingAddress.state);

  if (!process.env.RAZORPAY_KEY_SECRET) {
    return next(new AppError('Online payments are not configured yet.', 503));
  }

  const expectedSignature = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  if (expectedSignature !== razorpaySignature) {
    return next(new AppError('Payment verification failed. Please contact support if the amount was debited.', 400));
  }

  // The signature only proves this payment belongs to this Razorpay order. It
  // says nothing about which items it paid for or whether it was used before,
  // so both are checked here.
  const existingOrder = await Order.findOne({ razorpayPaymentId });
  if (existingOrder) {
    if (!existingOrder.customer?.equals(req.customer._id)) {
      return next(new AppError('This payment has already been used for another order.', 400));
    }
    // Same customer retrying (e.g. a dropped response) — the order is already placed.
    return res.status(200).json({ status: 'success', data: { order: existingOrder } });
  }

  const razorpay = getRazorpayInstance();
  const razorpayOrder = await callRazorpay(() => razorpay.orders.fetch(razorpayOrderId));

  const paidByCustomer = razorpayOrder.notes?.customerId;
  if (paidByCustomer && paidByCustomer !== req.customer._id.toString()) {
    return next(new AppError('This payment belongs to a different account.', 400));
  }

  // Honour the shipping fee this payment was priced with, even if the admin has
  // changed it since.
  const quotedShippingFee = razorpayOrder.notes?.shippingFee;

  const session = await mongoose.startSession();
  let order;

  const paymentFields = {
    paymentMethod: 'Razorpay',
    paymentStatus: 'Paid',
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    ...(quotedShippingFee !== undefined ? { shippingFee: Number(quotedShippingFee) } : {}),
  };

  try {
    await session.withTransaction(async () => {
      order =
        Array.isArray(items) && items.length
          ? await buildOrderFromItems(req.customer._id, shippingAddress, items, session, paymentFields, couponCode)
          : await buildOrderFromCart(req.customer._id, shippingAddress, session, paymentFields, couponCode);

      // Thrown inside the transaction so the stock and cart changes roll back.
      if (Math.round(order.totalAmount * 100) > Number(razorpayOrder.amount)) {
        throw new AppError(
          `The amount paid does not match this order's total. Please contact support with payment ID ${razorpayPaymentId}.`,
          400,
        );
      }
    });
  } catch (err) {
    // The customer has been charged at this point, so leave a trace for support.
    console.error(`Paid but no order created: payment ${razorpayPaymentId}:`, err.message);
    throw err;
  } finally {
    session.endSession();
  }

  res.status(201).json({ status: 'success', data: { order } });
});
