"use client";

import { createElement, useEffect, useState } from "react";

type RoomOption = {
  id: string;
  name: string;
  modelPath: string;
  view: string;
  price: string;
  description: string;
};

const roomOptions: RoomOption[] = [
  {
    id: "deluxe",
    name: "Deluxe Room",
    modelPath: "/models/deluxe-room.glb",
    view: "Balcony view",
    price: "INR 6,000/night",
    description: "A comfortable balcony-view room for up to 3 guests.",
  },
  {
    id: "garden",
    name: "Garden Room",
    modelPath: "/models/garden-room.glb",
    view: "Garden view",
    price: "INR 4,500/night",
    description: "A peaceful garden-view room for up to 2 guests.",
  },
  {
    id: "villa",
    name: "Lake View Villa",
    modelPath: "/models/lake-view-villa.glb",
    view: "Lake view",
    price: "INR 9,500/night",
    description: "A spacious lake-view villa for up to 4 guests.",
  },
  {
    id: "family-suite",
    name: "Family Suite",
    modelPath: "/models/family-suite.glb",
    view: "Sunrise view",
    price: "INR 12,000/night",
    description: "A family suite with space for up to 6 guests.",
  },
];

export default function DeluxeRoomPreview() {
  const [selectedRoom, setSelectedRoom] = useState<RoomOption | null>(null);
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
    <section className="room-preview" aria-labelledby="room-preview-heading">
      <div className="room-preview-copy">
        <p className="eyebrow">Explore the resort</p>
        <h2 id="room-preview-heading">Explore our rooms in 3D</h2>
        <p>Choose a room to rotate the model, zoom in, and explore the stay before you book.</p>
      </div>

      <div className="room-option-grid">
        {roomOptions.map((room) => (
          <article className="room-option-card" key={room.id}>
            <div>
              <span className="message-label">{room.view}</span>
              <h3>{room.name}</h3>
              <p>{room.description}</p>
            </div>
            <div className="room-option-footer">
              <strong>{room.price}</strong>
              <button className="room-preview-button" type="button" onClick={() => setSelectedRoom(room)}>
                View {room.name}
              </button>
            </div>
          </article>
        ))}
      </div>

      {selectedRoom && (
        <div
          className="room-viewer-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedRoom(null);
          }}
        >
          <section className="room-viewer-dialog" role="dialog" aria-modal="true" aria-labelledby="room-viewer-title">
            <header className="room-viewer-header">
              <div>
                <span className="message-label">Interactive preview</span>
                <h3 id="room-viewer-title">{selectedRoom.name}</h3>
              </div>
              <button className="room-viewer-close" type="button" onClick={() => setSelectedRoom(null)} aria-label={`Close ${selectedRoom.name} preview`}>
                ×
              </button>
            </header>

            <div className="room-viewer-stage">
              {!viewerReady && !viewerError && <p className="room-viewer-status">Loading the 3D room…</p>}
              {viewerError && <p className="room-viewer-status room-viewer-status-error">{viewerError}</p>}
              {viewerReady && !viewerError && createElement("model-viewer", {
                src: selectedRoom.modelPath,
                alt: `Interactive 3D model of the Ramanji ${selectedRoom.name}`,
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
