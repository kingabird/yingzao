"use client";

import { useState } from "react";

export default function LogoutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok && response.status !== 401) throw new Error("退出失败，请重试");
      try { localStorage.setItem("yingzao:logout", String(Date.now())); } catch {}
      window.location.replace("/login");
    } catch (error) { setError(error instanceof Error ? error.message : "退出失败，请重试"); setBusy(false); }
  }
  return <div className="global-logout"><button className="reader-action-button" disabled={busy} onClick={() => void logout()} type="button">{busy ? "正在退出…" : "退出登录"}</button>{error ? <span role="alert">{error}</span> : null}</div>;
}
