const express = require("express");

const router = express.Router();

// ==========================================
// HOME
// ==========================================

router.get("/", (req, res) => {
  res.send("MyCloud Server is Running 🚀");
});

// ==========================================
// HEALTH CHECK
// ==========================================

router.get("/health", (req, res) => {
  res.json({
    status: "ok",

    message: "MyCloud backend is healthy",
  });
});

module.exports = router;
