// import apiRequest from "./apiClient";

// export async function getFiles(folderPath = "") {
//   const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";

//   return apiRequest(`/files${query}`);
// }

// export async function uploadFile(file, folderPath = "") {
//   const formData = new FormData();

//   formData.append("file", file);

//   const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";

//   return apiRequest(`/upload${query}`, {
//     method: "POST",
//     body: formData,
//   });
// }

// export async function createFolder(name, parentPath = "") {
//   return apiRequest("/folders", {
//     method: "POST",

//     body: JSON.stringify({
//       name,
//       path: parentPath,
//     }),
//   });
// }

// export async function renameItem(itemPath, newName) {
//   return apiRequest("/items/rename", {
//     method: "PATCH",

//     body: JSON.stringify({
//       path: itemPath,
//       newName,
//     }),
//   });
// }

// export async function copyItem(source, destination) {
//   return apiRequest("/items/copy", {
//     method: "POST",

//     body: JSON.stringify({
//       source,
//       destination,
//     }),
//   });
// }

// export async function moveItem(source, destination) {
//   return apiRequest("/items/move", {
//     method: "POST",

//     body: JSON.stringify({
//       source,
//       destination,
//     }),
//   });
// }

// export async function searchFiles(query) {
//   return apiRequest(`/search?q=${encodeURIComponent(query)}`);
// }

// export async function getStats() {
//   return apiRequest("/stats");
// }

// export async function deleteFile(filename, folderPath = "") {
//   const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";

//   return apiRequest(`/files/${encodeURIComponent(filename)}${query}`, {
//     method: "DELETE",
//   });
// }

// export async function deleteFolder(folderPath) {
//   return apiRequest(`/folders?path=${encodeURIComponent(folderPath)}`, {
//     method: "DELETE",
//   });
// }

// // Generate file preview URL
// export const getPreviewUrl = (name, p = "") =>
//   `/api/preview/${encodeURIComponent(name)}${
//     p ? `?path=${encodeURIComponent(p)}` : ""
//   }`;

// // Generate file download URL
// export const getDownloadUrl = (name, p = "") =>
//   `/api/download/${encodeURIComponent(name)}${
//     p ? `?path=${encodeURIComponent(p)}` : ""
//   }`;

import apiRequest from "./apiClient";

export const API_BASE = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");

export async function getFiles(folderPath = "") {
  const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";

  return apiRequest(`/files${query}`);
}

export async function uploadFile(file, folderPath = "") {
  const formData = new FormData();
  formData.append("file", file);

  const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";

  return apiRequest(`/upload${query}`, {
    method: "POST",
    body: formData,
  });
}

export async function createFolder(name, parentPath = "") {
  return apiRequest("/folders", {
    method: "POST",
    body: JSON.stringify({
      name,
      path: parentPath,
    }),
  });
}

export async function renameItem(itemPath, newName) {
  return apiRequest("/items/rename", {
    method: "PATCH",
    body: JSON.stringify({
      path: itemPath,
      newName,
    }),
  });
}

export async function copyItem(source, destination) {
  return apiRequest("/items/copy", {
    method: "POST",
    body: JSON.stringify({
      source,
      destination,
    }),
  });
}

export async function moveItem(source, destination) {
  return apiRequest("/items/move", {
    method: "POST",
    body: JSON.stringify({
      source,
      destination,
    }),
  });
}

export async function searchFiles(query) {
  return apiRequest(`/search?q=${encodeURIComponent(query)}`);
}

export async function getStats() {
  return apiRequest("/stats");
}

export async function deleteFile(filename, folderPath = "") {
  const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";

  return apiRequest(`/files/${encodeURIComponent(filename)}${query}`, {
    method: "DELETE",
  });
}

export async function deleteFolder(folderPath) {
  return apiRequest(`/folders?path=${encodeURIComponent(folderPath)}`, {
    method: "DELETE",
  });
}

// export const getPreviewUrl = (name, folderPath = "") => {
//   const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";

//   return `${API_BASE}/preview/${encodeURIComponent(name)}${query}`;
// };

// export const getDownloadUrl = (name, folderPath = "") => {
//   const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";

//   return `${API_BASE}/download/${encodeURIComponent(name)}${query}`;
// };

export async function getDownloadUrl(filename, folderPath = "") {
  const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";
  const result = await apiRequest(
    `/download-url/${encodeURIComponent(filename)}${query}`,
  );
  const apiOrigin = new URL(API_BASE, window.location.origin).origin;
  return new URL(result.url, apiOrigin).toString();
}

export async function getPreviewUrl(filename, folderPath = "") {
  const query = folderPath ? `?path=${encodeURIComponent(folderPath)}` : "";
  const result = await apiRequest(
    `/preview-url/${encodeURIComponent(filename)}${query}`,
  );
  const apiOrigin = new URL(API_BASE, window.location.origin).origin;
  return new URL(result.url, apiOrigin).toString();
}

// Fetch protected files using the current bearer token.
export async function fetchFileBlob(url) {
  const token = localStorage.getItem("mycloud_token");
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    let message = `File request failed (${response.status})`;

    try {
      const errorData = await response.json();
      message = errorData.error || errorData.message || message;
    } catch {
      // Keep the default error message if the response isn't JSON.
    }

    throw new Error(message);
  }

  return response.blob();
}
