"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

export default function RoomQrConcierge() {
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setLink(`${window.location.origin}/concierge`);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function copyLink() {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section className="concierge-qr" aria-labelledby="concierge-qr-heading">
      <div>
        <p className="eyebrow">In-room concierge</p>
        <h2 id="concierge-qr-heading">Scan to speak with Ramanji</h2>
        <p>
          Place this QR code in each room so guests can open the voice receptionist for bookings, room service requests, transport, and resort questions.
        </p>
        {link && <code className="concierge-link">{link}</code>}
        <button className="concierge-copy" type="button" onClick={copyLink} disabled={!link}>
          {copied ? "Link copied" : "Copy concierge link"}
        </button>
      </div>
      <div className="concierge-qr-code" aria-label="QR code for the in-room voice concierge">
        {link ? <QRCodeSVG value={link} size={176} bgColor="#fffdf8" fgColor="#1f2a2a" level="M" includeMargin /> : <span>Preparing QR…</span>}
      </div>
    </section>
  );
}
