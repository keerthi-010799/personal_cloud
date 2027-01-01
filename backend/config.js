// require("dotenv").config();
// const path = require("path");

// const STORAGE_ROOT = path.resolve(
//   process.env.STORAGE_ROOT || "D:\\ServerData"
// );

// const TUS_TEMP_ROOT = path.resolve(
//   process.env.TUS_TEMP_ROOT || path.join(STORAGE_ROOT, ".tus-temp"),
// );

// const PORT = Number(process.env.PORT || 3000);

// const JWT_SECRET = process.env.JWT_SECRET || "CHANGE_ME_BEFORE_DEPLOYMENT";

// const MAX_UPLOAD_BYTES = Number(
//   process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024 * 1024,
// );

// const COOKIE_SECURE = process.env.COOKIE_SECURE === "true";

// if (JWT_SECRET === "CHANGE_ME_BEFORE_DEPLOYMENT") {
//   console.warn("WARNING: change JWT_SECRET in .env before deployment.");
// }

// module.exports = {
//   STORAGE_ROOT,
//   TUS_TEMP_ROOT,
//   PORT,
//   JWT_SECRET,
//   MAX_UPLOAD_BYTES,
//   COOKIE_SECURE,
// };



require("dotenv").config();
const path = require("path");

// Actual cloud storage: D:\Mycloud\storage
const STORAGE_ROOT = path.resolve(
  process.env.STORAGE_ROOT || path.join(__dirname, "..", "storage")
);

// Temporary tus uploads: D:\Mycloud\tus-temp
const TUS_TEMP_ROOT = path.resolve(
  process.env.TUS_TEMP_ROOT ||
    path.join(path.dirname(STORAGE_ROOT), "tus-temp")
);

const PORT = Number(process.env.PORT || 3000);

const JWT_SECRET =
  process.env.JWT_SECRET || "CHANGE_ME_BEFORE_DEPLOYMENT";

const MAX_UPLOAD_BYTES = Number(
  process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024 * 1024
);

const COOKIE_SECURE = process.env.COOKIE_SECURE === "true";

if (JWT_SECRET === "CHANGE_ME_BEFORE_DEPLOYMENT") {
  console.warn("WARNING: change JWT_SECRET in .env before deployment.");
}

console.log("Cloud storage:", STORAGE_ROOT);
console.log("Tus temporary storage:", TUS_TEMP_ROOT);

module.exports = {
  STORAGE_ROOT,
  TUS_TEMP_ROOT,
  PORT,
  JWT_SECRET,
  MAX_UPLOAD_BYTES,
  COOKIE_SECURE,
};
