const mongoose = require('mongoose');
const Order = require('../models/orderModel');
const Cart = require('../models/cartModel');
const Product = require('../models/productModel');
const Settings = require('../models/settingsModel');
const Coupon = require('../models/couponModel');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');
const { decrementVariantStock, restoreVariantStock } = require('./productController');
const { assertStateServiceable } = require('../utils/serviceability');
const { resolveCoupon, toOrderSnapshot } = require('../utils/coupon');
const { calculateShippingFee } = require('../utils/shipping');
const { parseQuantity } = require('../utils/quantity');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Reads the admin-configured delivery window and returns a Date that far out
// from now. Shared by the COD path here and the Razorpay verify path.
exports.getExpectedDeliveryDate = async () => {
  const settings = await Settings.getSingleton();
  return new Date(Date.now() + settings.expectedDeliveryDays * MS_PER_DAY);
};

const REQUIRED_ADDRESS_FIELDS = ['name', 'phone', 'line1', 'city', 'state', 'pincode'];

// Subtotal of either the Buy Now items or the customer's saved cart. Prices
// are always read from the product/variant, never trusted from the client.
// Used to price Razorpay orders and to preview a coupon before checkout.
exports.calculateItemsTotal = async (customerId, items) => {
  let itemsTotal = 0;

  if (Array.isArray(items) && items.length) {
    for (const requested of items) {
      const { productId, variantLabel } = requested;
      if (!productId || !variantLabel || !requested.quantity) {
        throw new AppError('Each item requires productId, variantLabel, and quantity', 400);
      }
      const quantity = parseQuantity(requested.quantity);

      const product = await Product.findOne({ _id: productId, active: true });
      if (!product) throw new AppError('One of the products in your order is no longer available', 400);

      const variant = product.variants.find((v) => v.label === variantLabel);
      if (!variant) throw new AppError(`Variant "${variantLabel}" no longer exists for "${product.name}"`, 400);

      itemsTotal += variant.price * quantity;
    }
    return itemsTotal;
  }

  const cart = await Cart.findOne({ customer: customerId }).populate('items.product');
  if (!cart || !cart.items.length) throw new AppError('Your cart is empty', 400);

  for (const cartItem of cart.items) {
    const product = cartItem.product;
    if (!product || !product.active) {
      throw new AppError('One of the products in your cart is no longer available', 400);
    }

    const variant = product.variants.find((v) => v.label === cartItem.variantLabel);
    if (!variant) throw new AppError(`Variant "${cartItem.variantLabel}" no longer exists for "${product.name}"`, 400);

    itemsTotal += variant.price * cartItem.quantity;
  }

  return itemsTotal;
};

// Shared by every payment path: applies the optional coupon to the items
// total, then adds shipping. Free shipping is judged on the pre-discount items
// total, so using a coupon never costs the customer their free delivery.
// Pass `session` when calling inside a transaction, and `quotedShippingFee` when
// the customer has already paid based on a fee, so that a settings change made
// in the meantime doesn't alter it.
exports.priceOrder = async ({ customerId, itemsTotal, couponCode, session, quotedShippingFee }) => {
  const shippingFee =
    quotedShippingFee ?? calculateShippingFee(itemsTotal, await Settings.getSingleton());

  if (!couponCode) {
    return { shippingFee, discountAmount: 0, coupon: null, totalAmount: itemsTotal + shippingFee };
  }

  const { coupon, discountAmount } = await resolveCoupon({ code: couponCode, customerId, itemsTotal, session });

  return {
    shippingFee,
    discountAmount,
    coupon,
    totalAmount: itemsTotal - discountAmount + shippingFee,
  };
};

// Shared by COD (createOrder below) and the Razorpay verify-payment flow
// (paymentController.js): validates the customer's cart, decrements stock for
// each line atomically, creates the Order, and clears the cart — all within
// the given session. `paymentFields` lets callers set paymentMethod/paymentStatus/
// razorpay* fields; defaults to the COD shape when omitted.
exports.buildOrderFromCart = async (customerId, shippingAddress, session, paymentFields = {}, couponCode = null) => {
  const cart = await Cart.findOne({ customer: customerId }).populate('items.product').session(session);
  if (!cart || !cart.items.length) {
    throw new AppError('Your cart is empty', 400);
  }

  const orderItems = [];

  for (const cartItem of cart.items) {
    const product = cartItem.product;
    if (!product || !product.active) {
      throw new AppError('One of the products in your cart is no longer available', 400);
    }

    const variant = product.variants.find((v) => v.label === cartItem.variantLabel);
    if (!variant) throw new AppError(`Variant "${cartItem.variantLabel}" no longer exists for "${product.name}"`, 400);

    await decrementVariantStock(product._id, cartItem.variantLabel, cartItem.quantity, session);

    orderItems.push({
      product: product._id,
      name: product.name,
      image: product.images?.[0],
      variantLabel: cartItem.variantLabel,
      price: variant.price,
      quantity: cartItem.quantity,
      subtotal: variant.price * cartItem.quantity,
    });
  }

  const itemsTotal = orderItems.reduce((sum, item) => sum + item.subtotal, 0);
  const pricing = await exports.priceOrder({
    customerId,
    itemsTotal,
    couponCode,
    session,
    quotedShippingFee: paymentFields.shippingFee,
  });
  const expectedDeliveryDate = await exports.getExpectedDeliveryDate();

  const created = await Order.create(
    [
      {
        customer: customerId,
        items: orderItems,
        shippingAddress,
        itemsTotal,
        coupon: pricing.coupon ? toOrderSnapshot(pricing.coupon, pricing.discountAmount) : undefined,
        discountAmount: pricing.discountAmount,
        shippingFee: pricing.shippingFee,
        totalAmount: pricing.totalAmount,
        expectedDeliveryDate,
        ...paymentFields,
      },
    ],
    { session },
  );

  if (pricing.coupon) {
    await Coupon.updateOne({ _id: pricing.coupon._id }, { $inc: { usedCount: 1 } }).session(session);
  }

  cart.items = [];
  await cart.save({ session });

  return created[0];
};

// "Buy Now" path: builds an order from a client-specified list of
// { productId, variantLabel, quantity } items instead of the persisted cart —
// the cart is never read or touched, so a Buy Now purchase can't clear or mix
// with whatever else the customer already has sitting in their cart. Prices
// are always looked up from the product/variant here, never trusted from the
// client, exactly like buildOrderFromCart above.
exports.buildOrderFromItems = async (customerId, shippingAddress, items, session, paymentFields = {}, couponCode = null) => {
  if (!Array.isArray(items) || !items.length) {
    throw new AppError('No items provided for this order', 400);
  }

  const orderItems = [];

  for (const requested of items) {
    const { productId, variantLabel } = requested;
    if (!productId || !variantLabel || !requested.quantity) {
      throw new AppError('Each item requires productId, variantLabel, and quantity', 400);
    }
    const quantity = parseQuantity(requested.quantity);

    const product = await Product.findOne({ _id: productId, active: true }).session(session);
    if (!product) throw new AppError('One of the products in your order is no longer available', 400);

    const variant = product.variants.find((v) => v.label === variantLabel);
    if (!variant) throw new AppError(`Variant "${variantLabel}" no longer exists for "${product.name}"`, 400);

    await decrementVariantStock(product._id, variantLabel, quantity, session);

    orderItems.push({
      product: product._id,
      name: product.name,
      image: product.images?.[0],
      variantLabel,
      price: variant.price,
      quantity,
      subtotal: variant.price * quantity,
    });
  }

  const itemsTotal = orderItems.reduce((sum, item) => sum + item.subtotal, 0);
  const pricing = await exports.priceOrder({
    customerId,
    itemsTotal,
    couponCode,
    session,
    quotedShippingFee: paymentFields.shippingFee,
  });
  const expectedDeliveryDate = await exports.getExpectedDeliveryDate();

  const created = await Order.create(
    [
      {
        customer: customerId,
        items: orderItems,
        shippingAddress,
        itemsTotal,
        coupon: pricing.coupon ? toOrderSnapshot(pricing.coupon, pricing.discountAmount) : undefined,
        discountAmount: pricing.discountAmount,
        shippingFee: pricing.shippingFee,
        totalAmount: pricing.totalAmount,
        expectedDeliveryDate,
        ...paymentFields,
      },
    ],
    { session },
  );

  if (pricing.coupon) {
    await Coupon.updateOne({ _id: pricing.coupon._id }, { $inc: { usedCount: 1 } }).session(session);
  }

  return created[0];
};

// POST /api/v1/customer/orders
// Optional `items` in the body (Buy Now) bypasses the cart entirely; omitting
// it (regular cart checkout) keeps the existing cart-based behavior.
exports.createOrder = catchAsync(async (req, res, next) => {
  const { shippingAddress, items, couponCode } = req.body;

  if (!shippingAddress || REQUIRED_ADDRESS_FIELDS.some((field) => !shippingAddress[field])) {
    return next(new AppError(`Please provide a complete shipping address (${REQUIRED_ADDRESS_FIELDS.join(', ')})`, 400));
  }

  await assertStateServiceable(shippingAddress.state);

  // This endpoint only ever creates COD orders (Razorpay has its own routes),
  // so this is the one place that needs to check the toggle.
  const settings = await Settings.getSingleton();
  if (!settings.codEnabled) {
    return next(new AppError('Cash on Delivery is currently unavailable. Please pay online instead.', 400));
  }

  const session = await mongoose.startSession();
  let order;

  try {
    await session.withTransaction(async () => {
      order = Array.isArray(items) && items.length
        ? await exports.buildOrderFromItems(req.customer._id, shippingAddress, items, session, {}, couponCode)
        : await exports.buildOrderFromCart(req.customer._id, shippingAddress, session, {}, couponCode);
    });
  } finally {
    session.endSession();
  }

  res.status(201).json({ status: 'success', data: { order } });
});

// GET /api/v1/customer/orders
exports.getMyOrders = catchAsync(async (req, res, next) => {
  const orders = await Order.find({ customer: req.customer._id }).sort('-createdAt');

  res.status(200).json({ status: 'success', results: orders.length, data: { orders } });
});

// GET /api/v1/customer/orders/:id
exports.getMyOrder = catchAsync(async (req, res, next) => {
  const order = await Order.findOne({ _id: req.params.id, customer: req.customer._id });
  if (!order) return next(new AppError('No order found with that ID', 404));

  res.status(200).json({ status: 'success', data: { order } });
});

// GET /api/v1/b2b/orders
exports.getMyB2BOrders = catchAsync(async (req, res, next) => {
  const orders = await Order.find({ b2bMember: req.b2bMember._id, source: 'B2B' }).sort('-createdAt');

  res.status(200).json({ status: 'success', results: orders.length, data: { orders } });
});

// GET /api/v1/b2b/orders/:id
exports.getMyB2BOrder = catchAsync(async (req, res, next) => {
  const order = await Order.findOne({ _id: req.params.id, b2bMember: req.b2bMember._id, source: 'B2B' });
  if (!order) return next(new AppError('No order found with that ID', 404));

  res.status(200).json({ status: 'success', data: { order } });
});

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/v1/admin/orders
// Supports ?page=1&limit=10&status=Confirmed&search=...
// `search` matches the order's short ID, status/payment fields, buyer business
// name, any item's product/variant name, every shipping-address field, and
// the linked customer's or B2B member's name/email/mobile/business name.
exports.getAllOrders = catchAsync(async (req, res, next) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 10));
  const { status, search } = req.query;

  const match = {};
  if (status) match.status = status;

  if (search && search.trim()) {
    // Order IDs are displayed as "#1A2B3C4D", so accept them pasted that way.
    const regex = new RegExp(escapeRegex(search.trim().replace(/^#/, '')), 'i');
    match.$or = [
      { idStr: regex },
      { status: regex },
      { paymentMethod: regex },
      { paymentStatus: regex },
      { source: regex },
      { buyerBusinessName: regex },
      { 'items.name': regex },
      { 'items.variantLabel': regex },
      { 'shippingAddress.name': regex },
      { 'shippingAddress.phone': regex },
      { 'shippingAddress.line1': regex },
      { 'shippingAddress.line2': regex },
      { 'shippingAddress.city': regex },
      { 'shippingAddress.state': regex },
      { 'shippingAddress.pincode': regex },
      { 'customerInfo.name': regex },
      { 'customerInfo.mobile': regex },
      { 'customerInfo.email': regex },
      { 'b2bInfo.name': regex },
      { 'b2bInfo.email': regex },
      { 'b2bInfo.businessName': regex },
    ];
  }

  const [listResult, summaryResult] = await Promise.all([
    Order.aggregate([
      { $addFields: { idStr: { $toUpper: { $toString: '$_id' } } } },
      {
        $lookup: {
          from: 'Customers',
          localField: 'customer',
          foreignField: '_id',
          as: 'customerInfo',
        },
      },
      { $unwind: { path: '$customerInfo', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'B2BMembers',
          localField: 'b2bMember',
          foreignField: '_id',
          as: 'b2bInfo',
        },
      },
      { $unwind: { path: '$b2bInfo', preserveNullAndEmptyArrays: true } },
      { $match: match },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          totalCount: [{ $count: 'count' }],
        },
      },
    ]),
    // Summary cards reflect ALL orders, independent of the current search/status filter.
    Order.aggregate([
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          pendingCount: {
            $sum: { $cond: [{ $in: ['$status', ['Confirmed', 'Processing']] }, 1, 0] },
          },
          deliveredCount: {
            $sum: { $cond: [{ $eq: ['$status', 'Delivered'] }, 1, 0] },
          },
          totalRevenue: {
            $sum: { $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$totalAmount', 0] },
          },
        },
      },
    ]),
  ]);

  const orders = (listResult[0]?.data || []).map((order) => {
    const { customerInfo, b2bInfo, idStr, ...rest } = order;
    return {
      ...rest,
      customer: order.customer
        ? { _id: customerInfo?._id, name: customerInfo?.name, mobile: customerInfo?.mobile }
        : undefined,
      b2bMember: order.b2bMember
        ? {
            _id: b2bInfo?._id,
            name: b2bInfo?.name,
            email: b2bInfo?.email,
            businessName: b2bInfo?.businessName,
          }
        : undefined,
    };
  });

  const total = listResult[0]?.totalCount?.[0]?.count || 0;
  const summary = summaryResult[0] || {};

  res.status(200).json({
    status: 'success',
    results: orders.length,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    data: { orders },
    summary: {
      totalOrders: summary.totalOrders || 0,
      pendingCount: summary.pendingCount || 0,
      deliveredCount: summary.deliveredCount || 0,
      totalRevenue: summary.totalRevenue || 0,
    },
  });
});

// Everything the admin order-details page shows about who placed the order.
const populateForAdmin = (query) =>
  query
    .populate('customer', 'name email mobile')
    .populate('b2bMember', 'name email phoneNumber businessName')
    .populate('quote', 'notes createdAt reviewedAt');

// GET /api/v1/admin/orders/:id
exports.getOrder = catchAsync(async (req, res, next) => {
  const order = await populateForAdmin(Order.findById(req.params.id));
  if (!order) return next(new AppError('No order found with that ID', 404));

  res.status(200).json({ status: 'success', data: { order } });
});

// PATCH /api/v1/admin/orders/:id/status
// Cancelling puts the items back in stock and releases the coupon use;
// re-opening a cancelled order takes them out again (and fails if there is no
// longer enough stock).
exports.updateOrderStatus = catchAsync(async (req, res, next) => {
  const { status } = req.body;

  if (!Order.ORDER_STATUSES.includes(status)) {
    return next(new AppError(`Status must be one of: ${Order.ORDER_STATUSES.join(', ')}`, 400));
  }

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(req.params.id).session(session);
      if (!order) throw new AppError('No order found with that ID', 404);
      if (order.status === status) return;

      if (status === 'Cancelled') {
        for (const item of order.items) {
          await restoreVariantStock(item.product, item.variantLabel, item.quantity, session);
        }
        order.stockRestored = true;
      } else if (order.status === 'Cancelled' && order.stockRestored) {
        for (const item of order.items) {
          await decrementVariantStock(item.product, item.variantLabel, item.quantity, session);
        }
        order.stockRestored = false;
      }

      if (order.coupon?.code && (status === 'Cancelled' || order.status === 'Cancelled')) {
        const change = status === 'Cancelled' ? -1 : 1;
        await Coupon.updateOne(
          { code: order.coupon.code, ...(change < 0 ? { usedCount: { $gt: 0 } } : {}) },
          { $inc: { usedCount: change } },
        ).session(session);
      }

      order.status = status;
      order.statusHistory = [...(order.statusHistory || []), { status, timestamp: new Date() }];
      await order.save({ session });
    });
  } finally {
    session.endSession();
  }

  const order = await populateForAdmin(Order.findById(req.params.id));
  res.status(200).json({ status: 'success', data: { order } });
});

// PATCH /api/v1/admin/orders/:id/payment-status
// Records that cash was (or wasn't) collected. Online payments are verified
// with Razorpay when the order is placed, so those can't be edited by hand.
exports.updatePaymentStatus = catchAsync(async (req, res, next) => {
  const { paymentStatus } = req.body;

  if (!['Pending', 'Paid'].includes(paymentStatus)) {
    return next(new AppError('Payment status must be "Pending" or "Paid"', 400));
  }

  const order = await Order.findById(req.params.id);
  if (!order) return next(new AppError('No order found with that ID', 404));

  if (order.paymentMethod === 'Razorpay') {
    return next(new AppError('Online payments are verified automatically and cannot be changed', 400));
  }

  order.paymentStatus = paymentStatus;
  await order.save();

  const updated = await populateForAdmin(Order.findById(order._id));
  res.status(200).json({ status: 'success', data: { order: updated } });
});
