// Shared by the admin orders list and the order details page.
export const STATUS_OPTIONS = [
  "Confirmed",
  "Processing",
  "Shipped",
  "Delivered",
  "Cancelled",
];

export const STATUS_STYLES = {
  Delivered: "bg-[#EAF3DE] text-[#3B6D11]",
  Shipped: "bg-[#E6F1FB] text-[#0C447C]",
  Processing: "bg-[#FAEEDA] text-[#854F0B]",
  Confirmed: "bg-[#EEEDFE] text-[#3C3489]",
  Cancelled: "bg-[#FCEBEB] text-[#A32D2D]",
};

export const orderNumber = (id) => `#${id.slice(-8).toUpperCase()}`;

// Cancelling changes stock, so it's worth a second look before it goes through.
export const confirmStatusChange = (order, status) =>
  status !== "Cancelled" ||
  window.confirm(
    `Cancel order ${orderNumber(order._id)}? Its items will go back into stock.`,
  );
