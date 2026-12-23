"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

const NAV = [
  { href: "/", label: "Front Page" },
  { href: "/levels", label: "Technical Desk" },
  { href: "/config", label: "Settings" },
];

function Nav() {
  const path = usePathname();
  return (
    <nav className="folio">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} className={(n.href === "/" ? path === "/" : path.startsWith(n.href)) ? "active" : ""}>
          {n.label}
        </Link>
      ))}
    </nav>
  );
}

const StaticNav = () => (
  <nav className="folio">
    {NAV.map((n) => (
      <Link key={n.href} href={n.href}>
        {n.label}
      </Link>
    ))}
  </nav>
);

export function Masthead() {
  const [today, setToday] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only values (date, saved theme)
    setToday(new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("ledger-theme", next);
    setTheme(next);
    window.dispatchEvent(new Event("ledger-theme"));
  };

  return (
    <header>
      <div className="masthead">
        <div className="masthead-eyebrow">
          <span>{today}</span>
          <span>Personal Edition</span>
          <span>
            <button className="theme-btn" onClick={toggle} aria-label="Toggle theme">
              {theme === "dark" ? "☀ Day" : "☾ Night"}
            </button>
          </span>
        </div>
        <h1 className="masthead-name">
          <Link href="/">The Daily Ledger</Link>
        </h1>
        <p className="masthead-tagline">Your markets, minus the noise: what to buy, what to sell, and where the levels are.</p>
      </div>
      <Suspense fallback={<StaticNav />}>
        <Nav />
      </Suspense>
    </header>
  );
}
