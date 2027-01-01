const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const db = require("../database");
const {authenticateToken} = require("../middleware/authmidware");
const router = express.Router();

// ==========================================
// REGISTER
// POST /api/auth/register
// ==========================================

router.post("/register", async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({
      error: "Username and password are required",
    });
  }

  const cleanUsername = username.trim();

  if (cleanUsername.length < 3) {
    return res.status(400).json({
      error: "Username must contain at least 3 characters",
    });
  }

  if (password.length < 6) {
    return res.status(400).json({
      error: "Password must contain at least 6 characters",
    });
  }

  try {
    const existingUser = db
      .prepare(
        `
                SELECT id
                FROM users
                WHERE username = ?
            `,
      )
      .get(cleanUsername);

    if (existingUser) {
      return res.status(409).json({
        error: "Username already exists",
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const createdAt = new Date().toISOString();

    const result = db
      .prepare(
        `
                INSERT INTO users
                (
                    username,
                    password_hash,
                    created_at
                )
                VALUES
                (
                    ?,
                    ?,
                    ?
                )
            `,
      )
      .run(cleanUsername, passwordHash, createdAt);

    res.status(201).json({
      message: "User registered successfully",

      user: {
        id: result.lastInsertRowid,
        username: cleanUsername,
      },
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to register user",
    });
  }
});

// ==========================================
// LOGIN
// POST /api/auth/login
// ==========================================

router.post("/login", async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({
      error: "Username and password are required",
    });
  }

  try {
    const user = db
      .prepare(
        `
                SELECT *
                FROM users
                WHERE username = ?
            `,
      )
      .get(username.trim());

    if (!user) {
      return res.status(401).json({
        error: "Invalid username or password",
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatches) {
      return res.status(401).json({
        error: "Invalid username or password",
      });
    }

    const token = jwt.sign(
      {
        id: user.id,
        username: user.username,
      },

      process.env.JWT_SECRET,

      {
        expiresIn: "7d",
      },
    );

    res.json({
      message: "Login successful",

      token,

      user: {
        id: user.id,
        username: user.username,
      },
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to login",
    });
  }
});

// ==========================================
// CURRENT USER
// GET /api/auth/me
// ==========================================

router.get(
  "/me",

  authenticateToken,

  (req, res) => {
    res.json({
      user: {
        id: req.user.id,
        username: req.user.username,
      },
    });
  },
);

module.exports = router;
