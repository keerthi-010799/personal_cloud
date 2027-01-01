// require("dotenv").config();

// const express = require("express");
// const cors = require("cors");

// require("./database");

// const authRoutes = require("./routes/auth");

// const fileRoutes = require("./routes/files");

// const systemRoutes = require("./routes/system");

// const app = express();

// const PORT = process.env.PORT || 3000;

// // ==========================================
// // CORS
// // ==========================================

// app.use(
//   cors({
//     origin: "http://localhost:5174",
//   }),
// );

// // ==========================================
// // JSON BODY
// // ==========================================

// app.use(express.json());

// // ==========================================
// // ROUTES
// // ==========================================

// app.use("/api/auth", authRoutes);

// app.use("/api", fileRoutes);

// app.use("/api", systemRoutes);

// // ==========================================
// // ERROR HANDLER
// // ==========================================

// app.use((error, req, res, next) => {
//   console.error(error.message);

//   res.status(400).json({
//     error: error.message,
//   });
// });

// // ==========================================
// // START SERVER
// // ==========================================

// app.listen(PORT, () => {
//   console.log(`MyCloud server running at http://localhost:${PORT}`);
// });

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("path");

require("./database");

const authRoutes = require("./routes/auth");

const fileRoutes = require("./routes/files");

const systemRoutes = require("./routes/system");

const app = express();

const PORT = process.env.PORT || 3000;

// ========================================
// CORS
// ========================================

app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);

// ========================================
// JSON REQUEST BODY
// ========================================

app.use(express.json());

// ========================================
// API ROUTES
// ========================================

// Authentication
app.use("/api/auth", authRoutes);

// System / health
app.use("/api", systemRoutes);

// Protected file routes
app.use("/api", fileRoutes);

// ========================================
// SERVE REACT FRONTEND
// ========================================

const frontendPath = path.join(__dirname, "../frontend/dist");

app.use(express.static(frontendPath));

// ========================================
// REACT SPA FALLBACK
// ========================================

// Express 5 compatible fallback.
// This sends React's index.html for
// browser routes that are not API routes.

app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api")) {
    return next();
  }

  res.sendFile(path.join(frontendPath, "index.html"));
});

// ========================================
// ERROR HANDLER
// ========================================

app.use((error, req, res, next) => {
  console.error(error.message);

  res.status(400).json({
    error: error.message,
  });
});

// ========================================
// START SERVER
// ========================================

app.listen(PORT, "0.0.0.0", () => {
  console.log("================================");

  console.log("☁️ MyCloud Server Started");

  console.log(`Local: http://localhost:${PORT}`);

  console.log(`Frontend: ${frontendPath}`);

  console.log("================================");
});
