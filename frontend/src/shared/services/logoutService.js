import { logout as adminLogout } from "./auth.service";
import { b2bLogout } from "./b2b.service";
import { logoutCustomer } from "./customer.service";

const LOGOUT_BY_ROLE = {
  admin: adminLogout,
  b2b: b2bLogout,
  customer: logoutCustomer,
};

export const handleLogout = async (role, navigate) => {
  try {
    const logoutRequest = LOGOUT_BY_ROLE[role];
    try {
      if (logoutRequest) await logoutRequest();
    } catch (error) {
      // 401 means the session has already ended, so there's nothing to log out of.
      if (error.response?.status !== 401) throw error;
    }

    localStorage.removeItem("user");

    switch (role) {
      case "admin":
        navigate("/admin/login", { replace: true });
        break;

      case "b2b":
        navigate("/b2b/login", { replace: true });
        break;

      case "customer":
        navigate("/customer/login", { replace: true });
        break;

      default:
        navigate("/", { replace: true });
    }
  } catch (error) {
    console.error(error);
  }
};
