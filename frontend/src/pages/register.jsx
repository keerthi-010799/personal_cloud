import { useState } from "react";

import { Cloud, User, Lock, UserPlus, ArrowLeft } from "lucide-react";

import { register } from "../api/authApi";

function Register({ onRegistered, onBackToLogin }) {
  const [username, setUsername] = useState("");

  const [password, setPassword] = useState("");

  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  const [success, setSuccess] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!username.trim() || !password || !confirmPassword) {
      setError("Please fill in all fields");

      return;
    }

    if (username.trim().length < 3) {
      setError("Username must contain at least 3 characters");

      return;
    }

    if (password.length < 6) {
      setError("Password must contain at least 6 characters");

      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match");

      return;
    }

    try {
      setLoading(true);

      await register(username.trim(), password);

      setSuccess("Account created successfully!");

      setTimeout(() => {
        onRegistered();
      }, 800);
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-background">
        <div className="login-glow glow-one"></div>

        <div className="login-glow glow-two"></div>
      </div>

      <div className="login-card">
        {/* BRAND */}

        <div className="brand-icon">
          <Cloud size={32} />
        </div>

        <h1>Create your account</h1>

        <p className="login-subtitle">Set up your private MyCloud</p>

        <form onSubmit={handleSubmit}>
          {/* USERNAME */}

          <div className="input-group">
            <label>Username</label>

            <div className="input-wrapper">
              <User size={18} />

              <input
                type="text"
                placeholder="Choose a username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </div>
          </div>

          {/* PASSWORD */}

          <div className="input-group">
            <label>Password</label>

            <div className="input-wrapper">
              <Lock size={18} />

              <input
                type="password"
                placeholder="Create a password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          </div>

          {/* CONFIRM PASSWORD */}

          <div className="input-group">
            <label>Confirm Password</label>

            <div className="input-wrapper">
              <Lock size={18} />

              <input
                type="password"
                placeholder="Confirm your password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>
          </div>

          {/* ERROR */}

          {error && <div className="error-message">{error}</div>}

          {/* SUCCESS */}

          {success && <div className="success-message">{success}</div>}

          {/* REGISTER BUTTON */}

          <button className="login-button" type="submit" disabled={loading}>
            <UserPlus size={18} />

            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>

        {/* BACK TO LOGIN */}

        <button className="back-login-button" onClick={onBackToLogin}>
          <ArrowLeft size={16} />
          Already have an account?
          <strong>Sign in</strong>
        </button>

        <div className="login-footer">Private • Simple • Yours</div>
      </div>
    </div>
  );
}

export default Register;
