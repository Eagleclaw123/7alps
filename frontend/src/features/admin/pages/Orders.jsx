import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  FiShoppingBag,
  FiClock,
  FiCheckCircle,
  FiDollarSign,
  FiChevronDown,
  FiEye,
} from "react-icons/fi";
import { CiSearch } from "react-icons/ci";
import StatCard from "../../../shared/dashboard/components/StatCard";
import Pagination from "../../../shared/components/ui/Pagination";
import {
  getAllOrders,
  updateOrderStatus,
} from "../../../shared/services/admin.service";
import {
  STATUS_OPTIONS,
  STATUS_STYLES,
  confirmStatusChange,
  orderNumber,
} from "../data/orderStatus";

const STATUS_FILTER_OPTIONS = ["All", ...STATUS_OPTIONS];

const PAYMENT_STYLES = {
  Paid: "text-[#3B6D11]",
  Pending: "text-[#854F0B]",
};

const PAGE_SIZE = 10;

const buyerName = (order) =>
  order.source === "B2B"
    ? `${order.b2bMember?.name || "B2B"} (${order.buyerBusinessName || "—"})`
    : order.customer?.name || "Guest";

// `fromOrders` lets the details page's back button return to this exact view.
const OrderLink = ({ order, className, children }) => (
  <Link
    to={`/admin/orders/${order._id}`}
    state={{ fromOrders: true }}
    className={className}
  >
    {children}
  </Link>
);

const columns = [
  {
    key: "id",
    header: "Order ID",
    render: (o) => (
      <OrderLink
        order={o}
        className="font-medium text-[#047B22] hover:underline"
      >
        {orderNumber(o._id)}
      </OrderLink>
    ),
  },
  { key: "customer", header: "Customer", render: (o) => buyerName(o) },
  {
    key: "products",
    header: "Products",
    render: (o) =>
      o.items.map((i) => `${i.name} (${i.variantLabel})`).join(", "),
  },
  {
    key: "total",
    header: "Total",
    render: (o) => `₹${o.totalAmount.toLocaleString()}`,
  },
  {
    key: "placedAt",
    header: "Date",
    render: (o) => new Date(o.placedAt).toLocaleDateString(),
  },
  {
    key: "expectedDeliveryDate",
    header: "Expected Delivery",
    render: (o) =>
      o.expectedDeliveryDate
        ? new Date(o.expectedDeliveryDate).toLocaleDateString()
        : "—",
  },
];

const Orders = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [totalPages, setTotalPages] = useState(1);

  // Page, search, and status live in the URL so that coming back from an
  // order's details (or refreshing) keeps the admin's place in the list.
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const search = searchParams.get("search") || "";
  const statusFilter = searchParams.get("status") || "All";
  const [searchInput, setSearchInput] = useState(search);

  const updateParams = (changes) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        Object.entries(changes).forEach(([key, value]) =>
          value ? next.set(key, value) : next.delete(key),
        );
        return next;
      },
      { replace: true },
    );

  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [summary, setSummary] = useState({
    totalOrders: 0,
    pendingCount: 0,
    deliveredCount: 0,
    totalRevenue: 0,
  });

  // Debounce the search box so we don't hit the API on every keystroke.
  useEffect(() => {
    const term = searchInput.trim();
    if (term === search) return undefined;

    // A new search term always starts back at page 1.
    const timer = setTimeout(
      () => updateParams({ search: term, page: null }),
      350,
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput, search]);

  useEffect(() => {
    // Ignore a slow response that arrives after a newer request was made.
    let cancelled = false;

    setLoading(true);
    setError("");
    getAllOrders({
      page,
      limit: PAGE_SIZE,
      status: statusFilter === "All" ? undefined : statusFilter,
      search: search || undefined,
    })
      .then(({ data }) => {
        if (cancelled) return;
        setOrders(data?.data?.orders || []);
        setTotalPages(data?.totalPages || 1);
        if (data?.summary) setSummary(data.summary);
      })
      .catch((err) => {
        if (cancelled) return;
        setOrders([]);
        setError(err.response?.data?.message || "Unable to load orders.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, search, statusFilter]);

  const handleStatusChange = async (order, status) => {
    if (!confirmStatusChange(order, status)) return;

    setError("");
    try {
      await updateOrderStatus(order._id, status);
      setOrders((prev) =>
        prev.map((o) => (o._id === order._id ? { ...o, status } : o)),
      );
    } catch (err) {
      setError(
        err.response?.data?.message || "Unable to update the order status.",
      );
    }
  };

  const renderStatusSelect = (order) => (
    <select
      value={order.status}
      onChange={(e) => handleStatusChange(order, e.target.value)}
      className={`rounded-full border-none px-3 py-1 text-xs font-medium outline-none ${STATUS_STYLES[order.status]}`}
    >
      {STATUS_OPTIONS.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );

  const renderPayment = (order) => (
    <span
      className={`text-sm font-medium ${PAYMENT_STYLES[order.paymentStatus]}`}
    >
      {order.paymentStatus} ({order.paymentMethod})
    </span>
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<FiShoppingBag size={20} />}
          label="Total orders"
          value={summary.totalOrders}
        />
        <StatCard
          icon={<FiClock size={20} />}
          label="Needs attention"
          value={summary.pendingCount}
        />
        <StatCard
          icon={<FiCheckCircle size={20} />}
          label="Delivered"
          value={summary.deliveredCount}
        />
        <StatCard
          icon={<FiDollarSign size={20} />}
          label="Revenue collected"
          value={`₹${summary.totalRevenue.toLocaleString()}`}
        />
      </div>

      <div className="rounded-2xl border border-gray-100 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <CiSearch
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              size={18}
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search order ID, customer, product, address..."
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-[#202020] outline-none transition focus:border-[#047B22] focus:ring-2 focus:ring-[#047B22]/10"
            />
          </div>

          <div className="relative w-full sm:w-auto">
            <button
              onClick={() => setStatusDropdownOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-gray-50 sm:w-auto sm:justify-start"
            >
              {statusFilter === "All" ? "Status" : statusFilter}
              <FiChevronDown size={16} />
            </button>

            {statusDropdownOpen && (
              <div className="absolute right-0 z-10 mt-2 w-48 overflow-hidden rounded-lg border border-gray-100 bg-white py-1 shadow-lg">
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    onClick={() => {
                      updateParams({
                        status: opt === "All" ? null : opt,
                        page: null,
                      });
                      setStatusDropdownOpen(false);
                    }}
                    className={`flex w-full items-center px-4 py-2 text-left text-sm transition hover:bg-gray-50 ${
                      statusFilter === opt
                        ? "font-medium text-[#047B22]"
                        : "text-gray-600"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600"
          >
            {error}
          </p>
        )}

        <div className="mt-5 hidden overflow-x-auto md:block">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-400">
                {columns.map((col) => (
                  <th key={col.key} className="py-3 pr-4 font-medium">
                    {col.header}
                  </th>
                ))}
                <th className="py-3 pr-4 font-medium">Status</th>
                <th className="py-3 pr-4 font-medium">Payment</th>
                <th className="py-3 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={columns.length + 3}
                    className="py-10 text-center text-gray-400"
                  >
                    Loading orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length + 3}
                    className="py-10 text-center text-gray-400"
                  >
                    No orders match this filter.
                  </td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr
                    key={order._id}
                    className="border-b border-gray-50 transition hover:bg-gray-50/60"
                  >
                    {columns.map((col) => (
                      <td key={col.key} className="py-3 pr-4">
                        {col.render(order)}
                      </td>
                    ))}
                    <td className="py-3 pr-4">{renderStatusSelect(order)}</td>
                    <td className="py-3 pr-4">{renderPayment(order)}</td>
                    <td className="py-3 text-right">
                      <OrderLink
                        order={order}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#047B22] px-3 py-1.5 text-xs font-medium text-[#047B22] transition hover:bg-[#EAF3DE]"
                      >
                        <FiEye size={14} />
                        View details
                      </OrderLink>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Cards — mobile */}
        <div className="mt-5 space-y-3 md:hidden">
          {loading ? (
            <p className="py-10 text-center text-gray-400">
              Loading orders...
            </p>
          ) : orders.length === 0 ? (
            <p className="py-10 text-center text-gray-400">
              No orders match this filter.
            </p>
          ) : (
            orders.map((order) => (
              <div
                key={order._id}
                className="rounded-xl border border-gray-100 p-4"
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-[#202020]">
                    {orderNumber(order._id)}
                  </span>
                  {renderStatusSelect(order)}
                </div>
                <div className="divide-y divide-gray-50 text-sm">
                  {columns.slice(1).map((col) => (
                    <div
                      key={col.key}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <span className="flex-shrink-0 text-gray-400">
                        {col.header}
                      </span>
                      <span className="text-right font-medium text-[#202020]">
                        {col.render(order)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-3 py-2">
                    <span className="flex-shrink-0 text-gray-400">
                      Payment
                    </span>
                    <span className="text-right">{renderPayment(order)}</span>
                  </div>
                </div>
                <OrderLink
                  order={order}
                  className="mt-3 flex items-center justify-center gap-2 rounded-lg border border-[#047B22] py-2 text-sm font-medium text-[#047B22] transition hover:bg-[#EAF3DE]"
                >
                  <FiEye size={14} />
                  View details
                </OrderLink>
              </div>
            ))
          )}
        </div>

        {!loading && orders.length > 0 && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            onPageChange={(next) => updateParams({ page: next })}
          />
        )}
      </div>
    </div>
  );
};

export default Orders;
