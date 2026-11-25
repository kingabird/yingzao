"use client";

import { type FormEvent, useState } from "react";

export default function LoginForm({ configured, next }: { configured: boolean; next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !configured) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: fields.get("username"), password: fields.get("password"), next }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "登录失败，请重试");
      window.location.replace(body.next);
    } catch (error) {
      setError(error instanceof Error ? error.message : "无法连接映造，请重试");
      setBusy(false);
    }
  }

  return (
    <form aria-busy={busy} className="login-form" onSubmit={submit}>
      <label htmlFor="login-username">账号</label>
      <input autoComplete="username" disabled={!configured || busy} id="login-username" maxLength={64} name="username" required />
      <label htmlFor="login-password">密码</label>
      <input autoComplete="current-password" disabled={!configured || busy} id="login-password" maxLength={512} name="password" required type="password" />
      {error || !configured ? <p className="login-error" role="alert">{error || "登录暂未配置，请联系管理员。"}</p> : null}
      <button className="reader-action-button reader-action-button--primary" disabled={!configured || busy} type="submit">{busy ? "正在登录…" : "登录"}</button>
    </form>
  );
}
