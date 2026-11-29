"use client";

import { useMemo, useState } from "react";

type Category = "spa" | "restaurant" | "activity";

const serviceOptions: Record<Category, Array<{ value: string; label: string; fixedTime?: string }>> = {
  spa: [
    { value: "spa_couple_package", label: "Spa couple package" },
    { value: "spa_single_massage", label: "Single 60-minute massage" },
  ],
  restaurant: [
    { value: "restaurant_breakfast", label: "Breakfast" },
    { value: "restaurant_lunch", label: "Lunch" },
    { value: "restaurant_dinner", label: "Dinner" },
  ],
  activity: [
    { value: "guided_nature_walk", label: "Guided nature walk", fixedTime: "06:30" },
    { value: "kayaking", label: "Kayaking", fixedTime: "16:00" },
    { value: "bonfire_evening", label: "Bonfire evening · Fri/Sat", fixedTime: "19:30" },
    { value: "cooking_class", label: "Cooking class · Sunday", fixedTime: "11:00" },
  ],
};

function tomorrow(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}

export default function ServiceRequestPanel({ callId, language }: { callId?: string; language: string }) {
  const [category, setCategory] = useState<Category>("spa");
  const [service, setService] = useState(serviceOptions.spa[0].value);
  const [requestedDate, setRequestedDate] = useState(tomorrow);
  const [requestedTime, setRequestedTime] = useState("");
  const [partySize, setPartySize] = useState(2);
  const [guestName, setGuestName] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const selectedService = useMemo(
    () => serviceOptions[category].find((option) => option.value === service) ?? serviceOptions[category][0],
    [category, service],
  );

  function changeCategory(nextCategory: Category) {
    setCategory(nextCategory);
    setService(serviceOptions[nextCategory][0].value);
    setRequestedTime("");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    setError("");

    try {
      const response = await fetch("/api/service-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callId,
          language,
          category,
          service,
          requestedDate,
          requestedTime: (selectedService.fixedTime ?? requestedTime) || undefined,
          partySize,
          guestName,
          notes: notes || undefined,
        }),
      });
      const payload = (await response.json()) as { ok?: boolean; result?: { label: string; requestedDate: string; requestedTime: string; status: string }; error?: { message?: string } };
      if (!response.ok || !payload.ok || !payload.result) {
        throw new Error(payload.error?.message ?? "The request could not be submitted.");
      }
      setStatus(`${payload.result.label} request recorded for ${payload.result.requestedDate} at ${payload.result.requestedTime}. The resort team will confirm it.`);
      setNotes("");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The request could not be submitted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="service-panel" aria-labelledby="service-panel-heading">
      <div className="service-panel-heading">
        <div>
          <p className="eyebrow">Guest services</p>
          <h2 id="service-panel-heading">Plan something special</h2>
          <p>Request spa treatments, restaurant seating, or resort activities.</p>
        </div>
        <span className="service-panel-note">Team confirmation required</span>
      </div>

      <form className="service-form" onSubmit={submit}>
        <label>
          Service type
          <select value={category} onChange={(event) => changeCategory(event.target.value as Category)}>
            <option value="spa">Spa</option>
            <option value="restaurant">Restaurant</option>
            <option value="activity">Activity</option>
          </select>
        </label>
        <label>
          Service
          <select value={service} onChange={(event) => { setService(event.target.value); setRequestedTime(""); }}>
            {serviceOptions[category].map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label>
          Date
          <input type="date" value={requestedDate} min={tomorrow()} onChange={(event) => setRequestedDate(event.target.value)} required />
        </label>
        <label>
          Time
          {selectedService.fixedTime ? (
            <input value={selectedService.fixedTime} readOnly aria-describedby="service-time-help" />
          ) : (
            <input type="time" value={requestedTime} onChange={(event) => setRequestedTime(event.target.value)} required aria-describedby="service-time-help" />
          )}
          <small id="service-time-help">{selectedService.fixedTime ? "Approved activity time" : category === "spa" ? "Spa: 10:00–20:00" : "Breakfast 07:30–10:30 · Lunch 12:30–15:30 · Dinner 19:00–23:00"}</small>
        </label>
        <label>
          Guests
          <input type="number" min={1} max={20} value={partySize} onChange={(event) => setPartySize(Number(event.target.value))} required />
        </label>
        <label>
          Guest name
          <input value={guestName} onChange={(event) => setGuestName(event.target.value)} placeholder="Your name" required />
        </label>
        <label className="service-form-wide">
          Notes (optional)
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Dietary needs, celebration, or other request" rows={2} />
        </label>
        <div className="service-form-actions service-form-wide">
          <button type="submit" disabled={busy}>{busy ? "Submitting…" : "Request service"}</button>
          {status && <p className="service-success" role="status">{status}</p>}
          {error && <p className="error-message" role="alert">{error}</p>}
        </div>
      </form>
    </section>
  );
}
