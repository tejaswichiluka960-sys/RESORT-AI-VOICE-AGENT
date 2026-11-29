"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type DashboardData = {
  summary: {
    totalCalls: number;
    confirmedBookings: number;
    cancelledBookings: number;
    revenue: number;
    queuedHandoffs: number;
  };
  bookings: Array<{
    id: string;
    booking_code: string;
    guest_name: string;
    room_type: string;
    check_in: string;
    check_out: string;
    guests: number;
    total: string | number;
    advance_due: string | number;
    status: string;
  }>;
  handoffs: Array<{
    id: string;
    reason: string;
    summary: string;
    status: string;
    created_at: string;
  }>;
  generatedAt: string;
};

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const response = await fetch("/api/dashboard", { cache: "no-store" });
        if (response.status === 401) {
          if (active) setNeedsLogin(true);
          return;
        }
        if (!response.ok) throw new Error("Dashboard data is unavailable.");
        const nextData = (await response.json()) as DashboardData;
        if (active) {
          setData(nextData);
          setError(null);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Dashboard data is unavailable.");
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/dashboard/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        throw new Error(response.status === 503 ? "Dashboard authentication is not configured." : "Incorrect dashboard password.");
      }
      setPassword("");
      setNeedsLogin(false);
      window.location.reload();
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Login failed.");
    } finally {
      setLoginBusy(false);
    }
  }

  if (needsLogin) {
    return (
      <main className="dashboard-shell">
        <section className="dashboard-login">
          <p className="eyebrow">Ramanji, Unique Resort</p>
          <h1>Owner dashboard</h1>
          <p className="dashboard-subtitle">Enter the dashboard password to view bookings and handoffs.</p>
          {error ? <p className="error-message">{error}</p> : null}
          <form className="dashboard-login-form" onSubmit={login}>
            <label htmlFor="dashboard-password">Dashboard password</label>
            <input id="dashboard-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoFocus />
            <button type="submit" disabled={loginBusy || !password}>{loginBusy ? "Checking…" : "Open dashboard"}</button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <div>
          <p className="eyebrow">Ramanji, Unique Resort</p>
          <h1>Owner dashboard</h1>
          <p className="dashboard-subtitle">Live bookings and guest handoffs refresh every 10 seconds.</p>
        </div>
        <Link className="dashboard-link" href="/">Open voice receptionist</Link>
      </header>

      <p className="dashboard-demo-note">Demo dashboard: add authentication before exposing this page publicly.</p>

      {error ? <p className="error-message">{error}</p> : null}

      <section className="metric-grid" aria-label="Resort metrics">
        <Metric label="Total calls" value={data?.summary.totalCalls ?? "—"} />
        <Metric label="Confirmed bookings" value={data?.summary.confirmedBookings ?? "—"} />
        <Metric label="Revenue" value={data ? money.format(data.summary.revenue) : "—"} />
        <Metric label="Handoffs queued" value={data?.summary.queuedHandoffs ?? "—"} />
      </section>

      <section className="dashboard-grid">
        <div className="dashboard-panel">
          <div className="panel-heading"><h2>Recent bookings</h2><span>{data?.summary.cancelledBookings ?? 0} cancelled</span></div>
          {data?.bookings.length ? (
            <div className="booking-list">
              {data.bookings.map((booking) => (
                <article className="booking-row" key={booking.id}>
                  <div><strong>{booking.guest_name}</strong><span>{booking.room_type} · {booking.guests} guests</span></div>
                  <div><strong>{money.format(Number(booking.total))}</strong><span>{booking.booking_code} · Advance {money.format(Number(booking.advance_due))}</span><span>{booking.check_in} to {booking.check_out}</span></div>
                  <span className={`booking-status booking-status-${booking.status}`}>{booking.status}</span>
                </article>
              ))}
            </div>
          ) : <p className="empty-dashboard">No bookings have been recorded yet.</p>}
        </div>

        <div className="dashboard-panel">
          <div className="panel-heading"><h2>Handoff queue</h2><span>Needs attention</span></div>
          {data?.handoffs.length ? data.handoffs.map((handoff) => (
            <article className="handoff-row" key={handoff.id}>
              <strong>{handoff.reason}</strong>
              <p>{handoff.summary}</p>
              <span>{handoff.status} · {new Date(handoff.created_at).toLocaleString("en-IN")}</span>
            </article>
          )) : <p className="empty-dashboard">No unresolved handoffs.</p>}
        </div>
      </section>

      <p className="dashboard-updated">{data ? `Last updated ${new Date(data.generatedAt).toLocaleTimeString("en-IN")}` : "Loading dashboard..."}</p>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <article className="metric-card"><span>{label}</span><strong>{value}</strong></article>;
}
