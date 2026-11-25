"use client";

import { type ReactNode, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isFocusRoute, isNavigationActive, NAV_ITEMS } from "@/lib/navigation";
import LogoutButton from "./logout-button";
import "./app-frame.css";

export default function AppFrame({ children, authenticationRequired = true }: { children: ReactNode; authenticationRequired?: boolean }) {
  const pathname = usePathname();
  const mobileNavigationRef = useRef<HTMLDetailsElement>(null);
  const currentItem = NAV_ITEMS.find((item) => isNavigationActive(item.href, pathname)) || NAV_ITEMS[0];

  useEffect(() => {
    mobileNavigationRef.current?.removeAttribute("open");
  }, [pathname]);

  useEffect(() => {
    if (!authenticationRequired || pathname === "/login") return;
    const login = () => window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    const restored = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    const loggedOut = (event: StorageEvent) => { if (event.key === "yingzao:logout") login(); };
    const visible = () => {
      if (document.visibilityState === "visible") void fetch("/api/auth/session", { cache: "no-store" }).then((response) => { if (response.status === 401) login(); }).catch(() => undefined);
    };
    window.addEventListener("pageshow", restored);
    window.addEventListener("storage", loggedOut);
    document.addEventListener("visibilitychange", visible);
    return () => { window.removeEventListener("pageshow", restored); window.removeEventListener("storage", loggedOut); document.removeEventListener("visibilitychange", visible); };
  }, [pathname, authenticationRequired]);

  if (pathname === "/login" || isFocusRoute(pathname)) {
    return children;
  }

  return (
    <div className="global-shell">
      <a className="global-skip-link" href="#global-main-content">跳到主要内容</a>
      <aside className="global-sidebar">
        <Link className="global-brand" href="/">
          映造
        </Link>
        <nav aria-label="全局导航" className="global-navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = isNavigationActive(item.href, pathname);

            return (
              <Link
                aria-current={isActive ? "page" : undefined}
                className="global-nav-link"
                data-active={isActive || undefined}
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            );
          })}
          {authenticationRequired ? <LogoutButton /> : null}
        </nav>
        <details className="global-mobile-navigation" ref={mobileNavigationRef}>
          <summary><span><small>当前栏目</small>{currentItem.label}</span><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="m7 9.5 5 5 5-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></summary>
          <nav aria-label="移动端全局导航">
            {NAV_ITEMS.map((item) => {
              const isActive = isNavigationActive(item.href, pathname);
              return <Link aria-current={isActive ? "page" : undefined} className="global-mobile-nav-link" data-active={isActive || undefined} href={item.href} key={item.href}>{item.label}</Link>;
            })}
            {authenticationRequired ? <LogoutButton /> : null}
          </nav>
        </details>
      </aside>
      <div className="global-content" id="global-main-content" tabIndex={-1}>{children}</div>
    </div>
  );
}
