const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.ObjectId,
      ref: 'Product',
      required: true,
    },
    name: { type: String, required: true },
    image: { type: String },
    variantLabel: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true },
    subtotal: { type: Number, required: true },
  },
  { _id: false },
);

const shippingAddressSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    line1: { type: String, required: true },
    line2: String,
    city: { type: String, required: true },
    state: { type: String, required: true },
    pincode: { type: String, required: true },
  },
  { _id: false },
);

// Snapshot of the coupon applied at checkout. Stored on the order itself so
// later edits or deletes of the Coupon don't change what the customer paid.
const orderCouponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    description: String,
    discountType: { type: String, enum: ['percentage', 'flat'], required: true },
    discountValue: { type: Number, required: true },
    discountAmount: { type: Number, required: true },
  },
  { _id: false },
);

const ORDER_STATUSES = ['Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    source: {
      type: String,
      enum: ['Customer', 'B2B'],
      default: 'Customer',
    },
    customer: {
      type: mongoose.Schema.ObjectId,
      ref: 'Customer',
    },
    b2bMember: {
      type: mongoose.Schema.ObjectId,
      ref: 'B2BMember',
    },
    quote: {
      type: mongoose.Schema.ObjectId,
      ref: 'Quote',
    },
    buyerBusinessName: {
      type: String,
      trim: true,
    },
    items: {
      type: [orderItemSchema],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: 'An order must have at least one item',
      },
    },
    shippingAddress: {
      type: shippingAddressSchema,
      required: true,
    },
    itemsTotal: { type: Number, required: true },
    coupon: orderCouponSchema,
    discountAmount: { type: Number, default: 0 },
    shippingFee: { type: Number, required: true, default: 0 },
    totalAmount: { type: Number, required: true },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'Confirmed',
    },
    // One entry per status change. Orders placed before this existed start
    // recording from their next change.
    statusHistory: {
      type: [statusHistorySchema],
      default: undefined,
    },
    // True while a cancelled order's items are back in stock, so re-opening it
    // only takes stock out again if cancelling actually returned it.
    stockRestored: {
      type: Boolean,
      default: false,
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid'],
      default: 'Pending',
    },
    paymentMethod: {
      type: String,
      enum: ['COD', 'Razorpay'],
      default: 'COD',
    },
    razorpayOrderId: String,
    // Unique so a single payment can never be used to create two orders.
    razorpayPaymentId: { type: String, unique: true, sparse: true },
    razorpaySignature: String,
    placedAt: {
      type: Date,
      default: Date.now,
    },
    // Snapshotted at creation time from the admin-configured Settings.expectedDeliveryDays —
    // deliberately not recomputed later, so changing the setting doesn't rewrite past orders.
    expectedDeliveryDate: {
      type: Date,
    },
  },
  { timestamps: true },
);

orderSchema.pre('validate', function () {
  if (!this.customer && !this.b2bMember) {
    throw new Error('Order must belong to either a customer or a B2B member');
  }

  if (this.isNew && !this.statusHistory?.length) {
    this.statusHistory = [{ status: this.status, timestamp: this.placedAt }];
  }
});

const Order = mongoose.model('Order', orderSchema, 'Orders');

module.exports = Order;
module.exports.ORDER_STATUSES = ORDER_STATUSES;
