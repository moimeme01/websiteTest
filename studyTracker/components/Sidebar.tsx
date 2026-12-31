"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSocial } from "./SocialProvider";
import { useTimer } from "./TimerProvider";
import { BASE_PATH } from "@/config/base-path";
import { api } from "@/lib/client";

export function PlaneIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 2c1 0 1.6 1.2 1.6 3v4.2l7.4 4.3v2.2l-7.4-2.2v4.1l2.2 1.7V21L12 20l-3.8 1v-1.7l2.2-1.7v-4.1L3 15.7v-2.2l7.4-4.3V5c0-1.8.6-3 1.6-3z" />
    </svg>
  );
}

const S = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

/** Simple, recognisable icons: home, list, control tower, chart, book, two gears. */
const ICONS: Record<string, React.ReactNode> = {
  "/": (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...S}>
      <path d="M3 11l9-7 9 7" />
      <path d="M5 10v10h5v-6h4v6h5V10" />
    </svg>
  ),
  "/sessions": (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...S}>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l3 2M9 2h6" />
    </svg>
  ),
  "/airport": (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...S}>
      <path d="M8 3h8l-1 5H9z" />
      <path d="M10 8v13M14 8v13M6 21h12" />
      <path d="M10 13h4" />
    </svg>
  ),
  "/world": (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...S}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
    </svg>
  ),
  "/admin": (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...S}>
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  ),
  "/analytics": (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...S}>
      <path d="M4 20h16" />
      <path d="M7 16v-5M12 16V6M17 16v-8" />
    </svg>
  ),
  "/courses": (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...S}>
      <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
      <path d="M4 21V5M8 7h7" />
    </svg>
  ),
  "/support": (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...S}>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <path d="M4 14h3v5H5a1 1 0 0 1-1-1zM20 14h-3v5h2a1 1 0 0 0 1-1z" />
      <path d="M19 19c0 2-2 3-5 3" />
    </svg>
  ),
  "/settings": (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...S} strokeWidth={1.6}>
      <path d="M14.2 16.0L16.1 17.0L15.4 18.9L13.3 18.2L11.9 19.6L12.6 21.7L10.7 22.4L9.7 20.5L7.7 20.5L6.7 22.4L4.8 21.7L5.5 19.6L4.1 18.2L2.0 18.9L1.3 17.0L3.2 16.0L3.2 14.0L1.3 13.0L2.0 11.1L4.1 11.8L5.5 10.4L4.8 8.3L6.7 7.6L7.7 9.5L9.7 9.5L10.7 7.6L12.6 8.3L11.9 10.4L13.3 11.8L15.4 11.1L16.1 13.0L14.2 14.0z" />
      <circle cx="8.7" cy="15" r="2.3" />
      <path d="M21.8 6.3L23.2 7.1L22.4 8.6L20.9 7.8L19.6 8.6L19.6 10.2L17.8 10.2L17.8 8.6L16.5 7.8L15.0 8.6L14.2 7.1L15.6 6.3L15.6 4.7L14.2 3.9L15.0 2.4L16.5 3.2L17.8 2.4L17.8 0.8L19.6 0.8L19.6 2.4L20.9 3.2L22.4 2.4L23.2 3.9L21.8 4.7z" />
      <circle cx="18.7" cy="5.5" r="0.9" />
    </svg>
  ),
};

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/sessions", label: "Sessions" },
  { href: "/airport", label: "Airport" },
  { href: "/world", label: "Friends" },
  { href: "/analytics", label: "Analytics" },
  { href: "/courses", label: "Courses" },
  { href: "/support", label: "Support" },
  { href: "/settings", label: "Settings" },
];

/** Icon rail that opens with the labels when you hover it (or tab into it). */
export default function Sidebar({ name, admin }: { name: string; admin: boolean }) {
  const path = usePathname();
  const { requests, visitors } = useSocial();
  const { timer } = useTimer();
  const live = timer.state === "running" || timer.state === "paused";
  const items = admin ? [...NAV, { href: "/admin", label: "Admin" }] : NAV;
  /** Little number on an icon: friend requests, or planes at your gate. */
  const badge = (href: string) => (href === "/world" ? requests : href === "/" ? visitors.length : 0);
  const logout = async () => {
    if (live && !window.confirm("Your session keeps running while you are logged out. Log out?")) return;
    await api("/api/auth/logout", "POST", {}).catch(() => {});
    window.location.assign(`${BASE_PATH}/login`);
  };
  return (
    <nav className="sidebar" aria-label="Main">
      <div className="sidebar-panel">
        <div className="brand">
          <span className="ico">
            <PlaneIcon />
          </span>
          <span className="txt">Airport</span>
        </div>
        <div className="nav">
          {items.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} title={n.label}>
                <span className="ico">
                  {ICONS[n.href]}
                  {badge(n.href) > 0 && <span className="badge">{badge(n.href)}</span>}
                </span>
                <span className="txt">{n.label}</span>
              </Link>
            );
          })}
        </div>
        <div className="foot">
          <span className="ico" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" {...S}>
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
            </svg>
          </span>
          <span className="txt foot-me">
            <b>{name}</b>
            <button type="button" onClick={logout}>
              Log out
            </button>
          </span>
        </div>
      </div>
    </nav>
  );
}
