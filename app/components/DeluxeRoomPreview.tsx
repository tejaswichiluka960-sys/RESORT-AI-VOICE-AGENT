"use client";

import { createElement, useEffect, useState } from "react";

const MODEL_PATH = "/models/deluxe-room.glb";

export default function DeluxeRoomPreview() {
  const [isOpen, setIsOpen] = useState(false);
  const [viewerReady, setViewerReady] = useState(false);
  const [viewerError, setViewerError] = useState("");

  useEffect(() => {
    let mounted = true;

    void import("@google/model-viewer")
      .then(() => {
        if (mounted) setViewerReady(true);
      })
      .catch(() => {
        if (mounted) setViewerError("The 3D viewer could not be loaded. Please try again.");
      });

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <section className="room-preview" aria-labelledby="deluxe-room-heading">
      <div className="room-preview-copy">
        <p className="eyebrow">Explore the resort</p>
        <h2 id="deluxe-room-heading">Step inside the Deluxe Room</h2>
        <p>
          Rotate the room, zoom in, and explore the balcony-view stay before you book.
        </p>
        <button className="room-preview-button" type="button" onClick={() => setIsOpen(true)}>
          View Deluxe Room
        </button>
      </div>

      {isOpen && (
        <div
          className="room-viewer-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsOpen(false);
          }}
        >
          <section className="room-viewer-dialog" role="dialog" aria-modal="true" aria-labelledby="room-viewer-title">
            <header className="room-viewer-header">
              <div>
                <span className="message-label">Interactive preview</span>
                <h3 id="room-viewer-title">Deluxe Room</h3>
              </div>
              <button className="room-viewer-close" type="button" onClick={() => setIsOpen(false)} aria-label="Close Deluxe Room preview">
                ×
              </button>
            </header>

            <div className="room-viewer-stage">
              {!viewerReady && !viewerError && <p className="room-viewer-status">Loading the 3D room…</p>}
              {viewerError && <p className="room-viewer-status room-viewer-status-error">{viewerError}</p>}
              {viewerReady && !viewerError && createElement("model-viewer", {
                src: MODEL_PATH,
                alt: "Interactive 3D model of the Ramanji Deluxe Room",
                ar: true,
                "camera-controls": true,
                "touch-action": "pan-y",
                "auto-rotate": true,
                "shadow-intensity": "1",
                exposure: "1",
                "environment-image": "neutral",
                loading: "eager",
                reveal: "auto",
                style: { width: "100%", height: "100%" },
              } as Record<string, unknown>)}
            </div>

            <p className="room-viewer-hint">Drag to rotate · Scroll or pinch to zoom · Use the fullscreen control when available</p>
          </section>
        </div>
      )}
    </section>
  );
}
