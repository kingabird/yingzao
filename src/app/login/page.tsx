import { readAuthConfig, safeReturnPath } from "@/lib/auth";
import LoginForm from "./login-form";
import "./login.css";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeReturnPath((await searchParams).next);
  return (
    <main className="login-page">
      <section aria-labelledby="login-title" className="login-card">
        <div className="login-brand">映造<span>YINGZAO</span></div>
        <h1 id="login-title">登录工作台</h1>
        <p className="login-intro">登录后，继续你的创作。</p>
        <LoginForm configured={Boolean(readAuthConfig())} next={next} />
      </section>
    </main>
  );
}
