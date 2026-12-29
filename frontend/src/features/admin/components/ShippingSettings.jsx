import { useEffect, useState } from "react";
import { FiPackage } from "react-icons/fi";
import {
  getSettings,
  updateSettings,
} from "../../../shared/services/admin.service";

const toForm = (settings) => ({
  fee: String(settings.shippingFee),
  freeEnabled: settings.freeShippingAbove !== null,
  freeAbove: String(settings.freeShippingAbove ?? 999),
});

const isWholeNumber = (value, min) =>
  value.trim() !== "" && Number.isInteger(Number(value)) && Number(value) >= min;

const inputClass =
  "w-28 rounded-lg border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-gray-400 disabled:bg-gray-50 disabled:text-gray-400";

const ShippingSettings = () => {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    getSettings()
      .then(({ data }) => {
        const loaded = toForm(data.data.settings);
        setForm(loaded);
        setSaved(loaded);
      })
      .catch(() => setMessage("Unable to load the shipping charges."));
  }, []);

  const change = (field, value) => {
    setMessage("");
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const isDirty = JSON.stringify(form) !== JSON.stringify(saved);

  const handleSave = async (e) => {
    e.preventDefault();

    if (!isWholeNumber(form.fee, 0)) {
      setMessage("Enter the shipping fee as a whole number, 0 or more.");
      return;
    }
    if (form.freeEnabled && !isWholeNumber(form.freeAbove, 1)) {
      setMessage("Enter the free shipping amount as a whole number, 1 or more.");
      return;
    }

    setSaving(true);
    setMessage("");
    try {
      const { data } = await updateSettings({
        shippingFee: Number(form.fee),
        freeShippingAbove: form.freeEnabled ? Number(form.freeAbove) : null,
      });
      const next = toForm(data.data.settings);
      setForm(next);
      setSaved(next);
      setMessage("Saved. This applies to new orders.");
    } catch (err) {
      setMessage(err.response?.data?.message || "Failed to save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 sm:p-6">
      <div className="mb-3 flex items-center gap-2">
        <FiPackage size={18} className="text-gray-500" />
        <h3 className="font-medium text-gray-800">Shipping Charges</h3>
      </div>
      <p className="mb-4 text-sm text-gray-500">
        What customers pay for delivery at checkout. Set the fee to 0 to ship
        every order free. B2B orders are not charged shipping.
      </p>

      {form ? (
        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm text-gray-600" htmlFor="shippingFee">
              Shipping fee (₹)
            </label>
            <input
              id="shippingFee"
              type="number"
              min={0}
              value={form.fee}
              onChange={(e) => change("fee", e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={form.freeEnabled}
                onChange={(e) => change("freeEnabled", e.target.checked)}
                className="accent-[#16442C]"
              />
              Free shipping on orders above (₹)
            </label>
            <input
              type="number"
              min={1}
              aria-label="Free shipping on orders above"
              value={form.freeAbove}
              disabled={!form.freeEnabled}
              onChange={(e) => change("freeAbove", e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving || !isDirty}
              className="rounded-lg bg-[#16442C] px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40"
            >
              {saving ? "Saving..." : "Save"}
            </button>
            {message && (
              <span role="status" className="text-sm text-gray-500">
                {message}
              </span>
            )}
          </div>
        </form>
      ) : (
        <p className="text-sm text-gray-400">{message || "Loading..."}</p>
      )}
    </div>
  );
};

export default ShippingSettings;
