const Admin = require('../models/adminModel');
const Customer = require('../models/customerModel');
const Order = require('../models/orderModel');
const Product = require('../models/productModel');
const Cart = require('../models/cartModel');
const Review = require('../models/reviewModel');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');

// Get all admins
exports.getAllAdmins = catchAsync(async (req, res, next) => {
  const admins = await Admin.find({ active: true });

  res.status(200).json({
    status: 'success',
    results: admins.length,
    data: { admins },
  });
});

// Get single admin
exports.getAdmin = catchAsync(async (req, res, next) => {
  const admin = await Admin.findById(req.params.id);

  if (!admin) {
    return next(new AppError('No admin found with that ID', 404));
  }

  res.status(200).json({
    status: 'success',
    data: { admin },
  });
});

// Update admin
exports.updateAdmin = catchAsync(async (req, res, next) => {
  const updateData = {};
  ['Name', 'Email', 'PhoneNumber', 'role', 'active'].forEach((field) => {
    if (req.body[field] !== undefined) updateData[field] = req.body[field];
  });

  const admin = await Admin.findByIdAndUpdate(req.params.id, updateData, {
    new: true,
    runValidators: true,
  });

  if (!admin) {
    return next(new AppError('No admin found with that ID', 404));
  }

  res.status(200).json({
    status: 'success',
    data: { admin },
  });
});

// Deactivate admin (soft delete)
exports.deleteAdmin = catchAsync(async (req, res, next) => {
  const admin = await Admin.findByIdAndUpdate(req.params.id, { active: false }, { new: true });

  if (!admin) {
    return next(new AppError('No admin found with that ID', 404));
  }

  res.status(204).json({ status: 'success', data: null });
});

// Dashboard stats
exports.getDashboardStats = catchAsync(async (req, res, next) => {
  const [totalAdmins, totalCustomers, totalProducts, orderStats] = await Promise.all([
    Admin.countDocuments({ active: true }),
    Customer.countDocuments(),
    Product.countDocuments({ active: true }),
    Order.aggregate([
      { $match: { status: { $ne: 'Cancelled' } } },
      { $group: { _id: null, totalOrders: { $sum: 1 }, totalRevenue: { $sum: '$totalAmount' } } },
    ]),
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      totalAdmins,
      totalCustomers,
      totalProducts,
      totalOrders: orderStats[0]?.totalOrders || 0,
      totalRevenue: orderStats[0]?.totalRevenue || 0,
    },
  });
});

// GET /api/v1/admin/customers
exports.getAllCustomers = catchAsync(async (req, res, next) => {
  const [customers, orderStats] = await Promise.all([
    Customer.find().select('+active').sort('-createdAt'),
    Order.aggregate([
      { $match: { source: 'Customer', status: { $ne: 'Cancelled' } } },
      { $group: { _id: '$customer', totalOrders: { $sum: 1 }, totalSpent: { $sum: '$totalAmount' } } },
    ]),
  ]);

  const statsByCustomer = new Map(
    orderStats.map((s) => [s._id.toString(), { totalOrders: s.totalOrders, totalSpent: s.totalSpent }]),
  );

  const customersWithStats = customers.map((customer) => {
    const stats = statsByCustomer.get(customer._id.toString()) || { totalOrders: 0, totalSpent: 0 };
    return { ...customer.toObject(), ...stats };
  });

  res.status(200).json({
    status: 'success',
    results: customersWithStats.length,
    data: { customers: customersWithStats },
  });
});

// Copies the admin-editable fields onto a customer. A blank mobile is stored as
// "not set" (never "") because the unique index would treat "" as a real value;
// the customer is asked for it the next time they log in.
const applyCustomerFields = (customer, body) => {
  ['name', 'email', 'active'].forEach((field) => {
    if (body[field] !== undefined) customer[field] = body[field];
  });
  if (body.mobile !== undefined) customer.mobile = String(body.mobile || '').trim() || undefined;
};

// POST /api/v1/admin/customers
// No password: customers sign in with a code sent to this email address.
exports.createCustomer = catchAsync(async (req, res, next) => {
  const customer = new Customer();
  applyCustomerFields(customer, req.body);
  await customer.save();

  res.status(201).json({ status: 'success', data: { customer } });
});

// PATCH /api/v1/admin/customers/:id
exports.updateCustomer = catchAsync(async (req, res, next) => {
  const customer = await Customer.findById(req.params.id).select('+active');
  if (!customer) return next(new AppError('No customer found with that ID', 404));

  applyCustomerFields(customer, req.body);
  await customer.save();

  res.status(200).json({ status: 'success', data: { customer } });
});

// DELETE /api/v1/admin/customers/:id
// A customer with any orders (cancelled ones included) can't be removed, since
// those orders would lose the record of who placed them.
exports.deleteCustomer = catchAsync(async (req, res, next) => {
  const customer = await Customer.findById(req.params.id);
  if (!customer) return next(new AppError('No customer found with that ID', 404));

  const orderCount = await Order.countDocuments({ customer: customer._id });
  if (orderCount > 0) {
    return next(
      new AppError(
        `${customer.name} has ${orderCount} order(s) on record, including any cancelled ones, so they can't be deleted. Deactivate them instead.`,
        400,
      ),
    );
  }

  await Promise.all([
    Cart.deleteOne({ customer: customer._id }),
    Review.deleteMany({ customer: customer._id }),
  ]);
  await customer.deleteOne();

  res.status(204).json({ status: 'success', data: null });
});
