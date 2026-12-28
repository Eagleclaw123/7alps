import { useEffect, useState } from "react";
import { FiEdit2, FiPlus, FiTrash2 } from "react-icons/fi";
import Badge from "../../../shared/dashboard/components/Badge";
import DataTable from "../../../shared/dashboard/components/DataTable";
import {
  createCustomer,
  deleteCustomer,
  getCustomers,
  updateCustomer,
} from "../../../shared/services/admin.service";

const PAGE_SIZE = 10;

const STATUS_STYLES = {
  Active: "bg-[#EAF3DE] text-[#3B6D11]",
  Inactive: "bg-gray-100 text-gray-500",
};

const emptyForm = { name: "", email: "", mobile: "" };

const FIELDS = [
  { name: "name", label: "Full name", required: true },
  { name: "email", label: "Email", type: "email", required: true },
  {
    name: "mobile",
    label: "Mobile (optional)",
    type: "tel",
    maxLength: 10,
    pattern: "[6-9][0-9]{9}",
    title: "A 10-digit Indian mobile number",
  },
];

const baseColumns = [
  {
    key: "name",
    header: "Customer",
    render: (c) => (
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF3DE] text-xs font-semibold text-[#3B6D11]">
          {(c.name || "?").charAt(0).toUpperCase()}
        </span>
        <span className="font-medium text-[#202020]">{c.name}</span>
      </div>
    ),
  },
  { key: "mobile", header: "Mobile", render: (c) => c.mobile || "—" },
  { key: "email", header: "Email", render: (c) => c.email || "—" },
  {
    key: "location",
    header: "Location",
    render: (c) => {
      const addr = c.addresses?.find((a) => a.isDefault) || c.addresses?.[0];
      return addr ? `${addr.city}, ${addr.state}` : "—";
    },
  },
  {
    key: "totalOrders",
    header: "Orders",
    render: (c) =>
      c.totalOrders > 0 ? (
        `${c.totalOrders} ${c.totalOrders === 1 ? "order" : "orders"}`
      ) : (
        <span className="text-gray-400">No orders yet</span>
      ),
  },
  {
    key: "totalSpent",
    header: "Amount spent",
    render: (c) => `₹${(c.totalSpent || 0).toLocaleString()}`,
  },
  {
    key: "createdAt",
    header: "Joined",
    render: (c) => new Date(c.createdAt).toLocaleDateString(),
  },
];

const Customers = () => {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadCustomers = () =>
    getCustomers()
      .then(({ data }) => setCustomers(data?.data?.customers || []))
      .catch((err) =>
        setError(err.response?.data?.message || "Unable to load customers."),
      )
      .finally(() => setLoading(false));

  useEffect(() => {
    loadCustomers();
  }, []);

  const openForm = (customer) => {
    setEditingId(customer?._id || null);
    setFormData({
      name: customer?.name || "",
      email: customer?.email || "",
      mobile: customer?.mobile || "",
    });
    setFormError("");
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      if (editingId) await updateCustomer(editingId, formData);
      else await createCustomer(formData);
      setFormOpen(false);
      setError("");
      await loadCustomers();
    } catch (err) {
      setFormError(err.response?.data?.message || "Unable to save customer.");
    } finally {
      setSubmitting(false);
    }
  };

  // Shared by the row actions, which have no form to show an error in.
  const runAction = async (request, fallback) => {
    setError("");
    try {
      await request();
      await loadCustomers();
    } catch (err) {
      setError(err.response?.data?.message || fallback);
    }
  };

  const handleToggleActive = (c) => {
    if (
      c.active &&
      !window.confirm(`Deactivate ${c.name}? They won't be able to log in.`)
    )
      return;
    runAction(
      () => updateCustomer(c._id, { active: !c.active }),
      "Unable to update customer.",
    );
  };

  const handleDelete = (c) => {
    if (
      !window.confirm(
        `Delete ${c.name}? Their account, cart and reviews will be removed. This can't be undone.`,
      )
    )
      return;
    runAction(async () => {
      await deleteCustomer(c._id);
      if (editingId === c._id) setFormOpen(false);
    }, "Unable to delete customer.");
  };

  const columns = [
    ...baseColumns,
    {
      key: "statusText",
      header: "Status",
      render: (c) => (
        <button
          type="button"
          onClick={() => handleToggleActive(c)}
          title={c.active ? "Deactivate" : "Activate"}
        >
          <Badge value={c.statusText} styles={STATUS_STYLES} />
        </button>
      ),
    },
    {
      key: "actions",
      header: "",
      render: (c) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => openForm(c)}
            aria-label={`Edit ${c.name}`}
            className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
          >
            <FiEdit2 size={16} />
          </button>
          <button
            type="button"
            onClick={() => handleDelete(c)}
            aria-label={`Delete ${c.name}`}
            className="rounded-lg p-1.5 text-gray-400 transition hover:bg-red-50 hover:text-red-500"
          >
            <FiTrash2 size={16} />
          </button>
        </div>
      ),
    },
  ];

  const rows = customers.map((c) => ({
    ...c,
    statusText: c.active ? "Active" : "Inactive",
  }));

  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 sm:p-6">
      {/* Header */}
      <div className="mb-1 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#202020] sm:text-2xl">
            Customers
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Everyone with a storefront account. Customers log in with a code
            sent to their email.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openForm(null)}
          className="flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#047B22] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#03641c]"
        >
          <FiPlus size={16} />
          Add customer
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="mt-5 grid gap-4 rounded-xl border border-gray-100 p-4 sm:grid-cols-3"
        >
          <h2 className="text-base font-semibold text-[#202020] sm:col-span-3">
            {editingId ? "Edit customer" : "Add customer"}
          </h2>
          {FIELDS.map(({ label, ...field }) => (
            <label
              key={field.name}
              className="space-y-1.5 text-xs font-medium text-gray-500"
            >
              {label}
              <input
                {...field}
                value={formData[field.name]}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    [field.name]: e.target.value,
                  }))
                }
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm font-normal text-[#202020] outline-none focus:border-[#047B22] focus:ring-2 focus:ring-[#047B22]/10"
              />
            </label>
          ))}

          {formError && (
            <p role="alert" className="text-sm text-red-600 sm:col-span-3">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-3 sm:col-span-3">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#047B22] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#03641c] disabled:opacity-60"
            >
              {submitting
                ? "Saving..."
                : editingId
                  ? "Save changes"
                  : "Create customer"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600"
        >
          {error}
        </p>
      )}

      {/* Stat strip */}
      <div className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="font-semibold text-[#202020]">
          {customers.length}{" "}
          {customers.length === 1 ? "customer" : "customers"}
        </span>
      </div>

      <div className="mt-4">
        {loading ? (
          <p className="py-10 text-center text-gray-500">
            Loading customers...
          </p>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            rowKey={(c) => c._id}
            searchKeys={["name", "mobile", "email"]}
            searchPlaceholder="Search customer"
            filters={[
              {
                field: "statusText",
                label: "Status",
                options: ["All", "Active", "Inactive"],
              },
            ]}
            pageSize={PAGE_SIZE}
            emptyMessage="No customers match this filter."
          />
        )}
      </div>
    </div>
  );
};

export default Customers;
