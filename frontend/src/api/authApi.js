import apiRequest from "./apiClient";

// =========================================
// REGISTER
// =========================================

export async function register(username, password) {
  return apiRequest("/auth/register", {
    method: "POST",

    body: JSON.stringify({
      username,
      password,
    }),
  });
}

// =========================================
// LOGIN
// =========================================

export async function login(username, password) {
  const data = await apiRequest("/auth/login", {
    method: "POST",

    body: JSON.stringify({
      username,
      password,
    }),
  });

  localStorage.setItem("mycloud_token", data.token);

  localStorage.setItem("mycloud_user", JSON.stringify(data.user));

  return data;
}

// =========================================
// CURRENT USER
// =========================================

export async function getCurrentUser() {
  return apiRequest("/auth/me");
}

// =========================================
// LOGOUT
// =========================================

export function logout() {
  localStorage.removeItem("mycloud_token");

  localStorage.removeItem("mycloud_user");
}

// =========================================
// LOGIN CHECK
// =========================================

export function isLoggedIn() {
  return Boolean(localStorage.getItem("mycloud_token"));
}
