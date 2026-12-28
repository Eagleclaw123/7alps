import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  FiArrowLeft,
  FiClock,
  FiCreditCard,
  FiMapPin,
  FiPackage,
  FiUser,
} from "react-icons/fi";
import Badge from "../../../shared/dashboard/components/Badge";
import {
  getOrder,
  updateOrderPaymentStatus,
  updateOrderStatus,
} from "../../../shared/services/admin.service";
import {
  STATUS_OPTIONS,
  STATUS_STYLES,
  confirmStatusChange,
  orderNumber,
} from "../data/orderStatus";

const PAYMENT_STYLES = {
  Paid: "bg-[#EAF3DE] text-[#3B6D11]",
  Pending: "bg-[#FAEEDA] text-[#854F0B]",
};

const money = (value) => `₹${(value || 0).toLocaleString("en-IN")}`;

const formatDate = (value) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const formatDateTime = (value) =>
  new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const Card = ({ title, icon, children }) => (
  <section className="rounded-2xl border border-gray-100 bg-white p-4 sm:p-6">
    <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-[#202020]">
      <span className="text-[#047B22]">{icon}</span>
      {title}
    </h2>
    {children}
  </section>
);

// Rows without a value are left out rather than shown empty.
const Row = ({ label, children }) =>
  children ? (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-gray-400">{label}</span>
      <span className="min-w-0 break-words text-right font-medium text-[#202020]">
        {children}
      </span>
    </div>
  ) : null;

const ItemImage = ({ src, alt }) => {
  // Order items keep the image URL from when the order was placed, which stops
  // working once the product's photos are replaced.
  const [failed, setFailed] = useState(false);

  return src && !failed ? (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className="h-14 w-14 shrink-0 rounded-lg bg-gray-100 object-cover"
    />
  ) : (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
      <FiPackage size={20} />
    </span>
  );
};

const OrderDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [order, setOrder] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;

    setOrder(null);
    setLoadError("");
    setActionError("");

    getOrder(id)
      .then(({ data }) => {
        if (!cancelled) setOrder(data.data.order);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err.response?.data?.message || "Unable to load this order.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Going back in history returns to the same page, search, and filter.
  const goBack = () =>
    location.state?.fromOrders ? navigate(-1) : navigate("/admin/orders");

  const save = async (request) => {
    setSaving(true);
    setActionError("");
    try {
      const { data } = await request();
      setOrder(data.data.order);
    } catch (err) {
      setActionError(
        err.response?.data?.message || "Unable to update this order.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = (status) => {
    if (!confirmStatusChange(order, status)) return;
    save(() => updateOrderStatus(order._id, status));
  };

  const backButton = (
    <button
      type="button"
      onClick={goBack}
      className="flex items-center gap-2 text-sm font-medium text-gray-500 transition hover:text-[#047B22]"
    >
      <FiArrowLeft size={16} />
      Back to orders
    </button>
  );

  if (!order) {
    return (
      <div className="space-y-6">
        {backButton}
        <div className="rounded-2xl border border-gray-100 bg-white p-10 text-center text-sm">
          {loadError ? (
            <p className="text-red-600">{loadError}</p>
          ) : (
            <p className="text-gray-400">Loading order...</p>
          )}
        </div>
      </div>
    );
  }

  const isB2B = order.source === "B2B";
  const isOnline = order.paymentMethod === "Razorpay";
  const isPaid = order.paymentStatus === "Paid";
  const address = order.shippingAddress || {};
  const history = order.statusHistory || [];
  const unitCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="space-y-6">
      {backButton}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold text-[#202020] sm:text-2xl">
              Order {orderNumber(order._id)}
            </h1>
            <Badge value={order.status} styles={STATUS_STYLES} />
          </div>
          <p className="mt-1 text-sm text-gray-500">
            Placed {formatDateTime(order.placedAt)} ·{" "}
            {isB2B ? "B2B order" : "Customer order"}
          </p>
        </div>

        <label className="flex items-center gap-3 text-sm text-gray-500">
          Update status
          <select
            value={order.status}
            disabled={saving}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-[#202020] outline-none focus:border-[#047B22] disabled:opacity-60"
          >
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
      </div>

      {actionError && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600"
        >
          {actionError}
        </p>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card
            title={`Items (${unitCount} ${unitCount === 1 ? "unit" : "units"})`}
            icon={<FiPackage size={18} />}
          >
            <ul className="divide-y divide-gray-50">
              {order.items.map((item) => (
                <li
                  key={`${item.product}-${item.variantLabel}`}
                  className="flex items-center gap-4 py-3"
                >
                  <ItemImage src={item.image} alt={item.name} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[#202020]">{item.name}</p>
                    <p className="mt-0.5 text-sm text-gray-400">
                      {item.variantLabel} · {money(item.price)} ×{" "}
                      {item.quantity}
                    </p>
                  </div>
                  <span className="font-medium text-[#202020]">
                    {money(item.subtotal)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-3 border-t border-gray-100 pt-3">
              <Row label="Items total">{money(order.itemsTotal)}</Row>
              {order.discountAmount > 0 && (
                <Row
                  label={`Discount${order.coupon?.code ? ` (${order.coupon.code})` : ""}`}
                >
                  −{money(order.discountAmount)}
                </Row>
              )}
              <Row label="Shipping">
                {order.shippingFee > 0 ? money(order.shippingFee) : "Free"}
              </Row>
              <div className="mt-2 flex items-center justify-between border-t border-gray-100 pt-3 text-base font-semibold text-[#202020]">
                <span>Total</span>
                <span>{money(order.totalAmount)}</span>
              </div>
            </div>
          </Card>

          <Card title="Status history" icon={<FiClock size={18} />}>
            {history.length > 0 ? (
              <ol className="space-y-3">
                {history.map((entry, index) => (
                  <li
                    key={`${entry.status}-${entry.timestamp}-${index}`}
                    className="flex items-center justify-between gap-4 text-sm"
                  >
                    <Badge value={entry.status} styles={STATUS_STYLES} />
                    <span className="text-gray-500">
                      {formatDateTime(entry.timestamp)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-gray-400">
                No changes recorded yet. Status changes from now on will be
                listed here.
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card
            title={isB2B ? "B2B member" : "Customer"}
            icon={<FiUser size={18} />}
          >
            {isB2B ? (
              <>
                <Row label="Name">{order.b2bMember?.name || "Deleted member"}</Row>
                <Row label="Business">{order.b2bMember?.businessName}</Row>
                <Row label="Email">{order.b2bMember?.email}</Row>
                <Row label="Phone">{order.b2bMember?.phoneNumber}</Row>
                <Row label="Buyer business">{order.buyerBusinessName}</Row>
                <Row label="Quote notes">{order.quote?.notes}</Row>
              </>
            ) : (
              <>
                <Row label="Name">{order.customer?.name || "Deleted customer"}</Row>
                <Row label="Email">{order.customer?.email}</Row>
                <Row label="Mobile">{order.customer?.mobile}</Row>
              </>
            )}
          </Card>

          <Card title="Delivery" icon={<FiMapPin size={18} />}>
            <address className="text-sm not-italic leading-6 text-[#202020]">
              <span className="font-medium">{address.name}</span>
              <br />
              {address.line1}
              <br />
              {address.line2 && (
                <>
                  {address.line2}
                  <br />
                </>
              )}
              {address.city}, {address.state} - {address.pincode}
              <br />
              <a
                href={`tel:${address.phone}`}
                className="text-[#047B22] hover:underline"
              >
                {address.phone}
              </a>
            </address>
            {order.expectedDeliveryDate && (
              <div className="mt-3 border-t border-gray-100 pt-3">
                <Row label="Expected by">
                  {formatDate(order.expectedDeliveryDate)}
                </Row>
              </div>
            )}
          </Card>

          <Card title="Payment" icon={<FiCreditCard size={18} />}>
            <Row label="Method">
              {isOnline ? "Online (Razorpay)" : "Cash on Delivery"}
            </Row>
            <Row label="Status">
              <Badge value={order.paymentStatus} styles={PAYMENT_STYLES} />
            </Row>
            <Row label="Payment ID">{order.razorpayPaymentId}</Row>
            <Row label="Razorpay order">{order.razorpayOrderId}</Row>

            {!isOnline && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  save(() =>
                    updateOrderPaymentStatus(
                      order._id,
                      isPaid ? "Pending" : "Paid",
                    ),
                  )
                }
                className="mt-4 w-full rounded-lg border border-[#047B22] px-4 py-2 text-sm font-medium text-[#047B22] transition hover:bg-[#EAF3DE] disabled:opacity-60"
              >
                {isPaid ? "Mark as not paid" : "Mark as paid"}
              </button>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default OrderDetails;
