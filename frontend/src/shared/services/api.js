// src/services/api.js

import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api/v1",
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  if (config.data instanceof FormData) {
    delete config.headers["Content-Type"];
  } else {
    config.headers["Content-Type"] = "application/json";
  }

  return config;
});

// Which signed-in role each part of the API belongs to. `/products` and
// `/categories` have public routes too, but those never answer 401.
const ROLE_PREFIXES = {
  admin: ["/admin", "/auth", "/products", "/categories"],
  b2b: ["/b2b"],
  customer: ["/customer"],
};

const CUSTOMER_PAGES = ["/checkout", "/customer/"];

// The login is remembered in localStorage but the session itself is a cookie.
// Once the cookie expires, drop the stale login and ask the user to sign in
// again rather than leaving them on pages that can only fail to load.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      let role;
      try {
        role = JSON.parse(localStorage.getItem("user"))?.role;
      } catch {
        role = null;
      }

      const url = error.config?.url || "";
      if (ROLE_PREFIXES[role]?.some((prefix) => url.startsWith(prefix))) {
        localStorage.removeItem("user");

        const { pathname } = window.location;
        const needsLogin =
          role === "customer"
            ? CUSTOMER_PAGES.some((page) => pathname.startsWith(page))
            : pathname.startsWith(`/${role}`);

        if (needsLogin && !pathname.endsWith("/login")) {
          window.location.replace(`/${role}/login`);
        }
      }
    }

    return Promise.reject(error);
  },
);

export default api;
