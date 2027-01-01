import { useState } from "react";

import Login from "./pages/login";

import Register from "./pages/register";

import Dashboard from "./pages/dashboard";

import { isLoggedIn } from "./api/authApi";

function App() {
  const [loggedIn, setLoggedIn] = useState(isLoggedIn());

  const [showRegister, setShowRegister] = useState(false);

  // =========================================
  // ALREADY LOGGED IN
  // =========================================

  if (loggedIn) {
    return <Dashboard onLogout={() => setLoggedIn(false)} />;
  }

  // =========================================
  // REGISTER PAGE
  // =========================================

  if (showRegister) {
    return (
      <Register
        onRegistered={() => {
          setShowRegister(false);
        }}
        onBackToLogin={() => {
          setShowRegister(false);
        }}
      />
    );
  }

  // =========================================
  // LOGIN PAGE
  // =========================================

  return (
    <Login
      onLogin={() => setLoggedIn(true)}
      onRegister={() => setShowRegister(true)}
    />
  );
}

export default App;
