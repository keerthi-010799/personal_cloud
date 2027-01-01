import { useState } from "react";

import { Cloud, Lock, User, LogIn, UserPlus } from "lucide-react";

import { login } from "../api/authApi";

function Login({ onLogin, onRegister }) {
  const [username, setUsername] = useState("");

  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();

    setError("");

    if (!username || !password) {
      setError("Please enter username and password");

      return;
    }

    try {
      setLoading(true);

      await login(username, password);

      onLogin();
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
        <div className="brand-icon">
          <Cloud size={32} />
        </div>

        <h1>Welcome to MyCloud</h1>

        <p className="login-subtitle">Your private personal cloud</p>

        <form onSubmit={handleSubmit}>
          <div className="input-group">
            <label>Username</label>

            <div className="input-wrapper">
              <User size={18} />

              <input
                type="text"
                placeholder="Enter username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </div>
          </div>

          <div className="input-group">
            <label>Password</label>

            <div className="input-wrapper">
              <Lock size={18} />

              <input
                type="password"
                placeholder="Enter password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          </div>

          {error && <div className="error-message">{error}</div>}

          <button className="login-button" type="submit" disabled={loading}>
            <LogIn size={18} />

            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        {/* REGISTER */}

        <div className="register-divider">
          <span>or</span>
        </div>

        <button className="register-button" onClick={onRegister}>
          <UserPlus size={18} />
          Create new account
        </button>

        <div className="login-footer">Private • Simple • Yours</div>
      </div>
    </div>
  );
}

export default Login;
