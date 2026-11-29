"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import DeluxeRoomPreview from "./DeluxeRoomPreview";
import ServiceRequestPanel from "./ServiceRequestPanel";
import RoomQrConcierge from "./RoomQrConcierge";

type Language = "en-IN" | "hi-IN" | "te-IN";
type MessageRole = "user" | "assistant";

type ChatMessage = {
  id: string;
  role: MessageRole;
  text: string;
};

type BookingCard = {
  bookingId: string;
  bookingCode?: string;
  roomType: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  total: number;
  advanceDue: number;
};

type RecognitionResultEvent = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
};

type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type RecognitionConstructor = new () => RecognitionLike;

type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

const languageOptions: Array<{ value: Language; label: string }> = [
  { value: "en-IN", label: "English" },
  { value: "hi-IN", label: "हिन्दी" },
  { value: "te-IN", label: "తెలుగు" },
];

function messageId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function CallScreen({ mode = "public" }: { mode?: "public" | "room" }) {
  const [language, setLanguage] = useState<Language>("en-IN");
  const [callId, setCallId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [bookingCard, setBookingCard] = useState<BookingCard | null>(null);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [typedMessage, setTypedMessage] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [voiceUnavailable, setVoiceUnavailable] = useState(false);
  const [status, setStatus] = useState("Ready to listen");
  const [error, setError] = useState("");
  const [speechSupported] = useState(() => {
    if (typeof window === "undefined") return true;
    const speechWindow = window as SpeechWindow;
    return Boolean(
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition,
    );
  });

  const recognitionRef = useRef<RecognitionLike | null>(null);
  const finalTranscriptRef = useRef("");
  const callIdRef = useRef<string | undefined>(undefined);
  const languageRef = useRef(language);
  const assistantMessageIdRef = useRef<string | undefined>(undefined);
  const sendTurnRef = useRef<((text: string) => Promise<void>) | null>(null);

  useEffect(() => {
    languageRef.current = language;
    if (recognitionRef.current) {
      recognitionRef.current.lang = language;
    }
  }, [language]);

  useEffect(() => {
    sendTurnRef.current = sendTurn;
  });

  useEffect(() => {
    const speechWindow = window as SpeechWindow;
    const Recognition =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

    if (!Recognition) {
      return;
    }

    const recognition = new Recognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = languageRef.current;

    recognition.onstart = () => {
      window.speechSynthesis.cancel();
      finalTranscriptRef.current = "";
      setInterimTranscript("");
      setIsListening(true);
      setError("");
      setStatus("Listening…");
    };

    recognition.onresult = (event) => {
      let interim = "";
      let finalText = finalTranscriptRef.current;

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) {
          finalText += result[0].transcript;
        } else {
          interim += result[0].transcript;
        }
      }

      finalTranscriptRef.current = finalText;
      setInterimTranscript(interim);
    };

    recognition.onerror = (event) => {
      if (event.error === "network") {
        setVoiceUnavailable(true);
        setError("Browser voice recognition could not reach its speech service. Use the text box below, or open this page in Chrome or Edge with internet access.");
        setStatus("Voice input unavailable · type below");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        setError(`Voice input error: ${event.error ?? "unknown"}. You can use the text box below instead.`);
        setStatus("Voice input unavailable · type below");
      }
      setIsListening(false);
      if (event.error === "aborted" || event.error === "no-speech") {
        setStatus("Ready to listen");
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimTranscript("");
      const transcript = finalTranscriptRef.current.trim();
      finalTranscriptRef.current = "";

      if (transcript) {
        void sendTurnRef.current?.(transcript);
      } else {
        setStatus("Ready to listen");
      }
    };

    const handleOnline = () => {
      setVoiceUnavailable(false);
      setError("");
      setStatus("Ready to listen");
    };
    const handleOffline = () => {
      setVoiceUnavailable(true);
      setIsListening(false);
      setError("Your browser is offline. Reconnect to the internet or use the text box below.");
      setStatus("Voice input unavailable · offline");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    recognitionRef.current = recognition;

    return () => {
      recognition.abort();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.speechSynthesis.cancel();
    };
  }, []);

  function speak(text: string) {
    if (!window.speechSynthesis || !text.trim()) {
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = languageRef.current;
    utterance.rate = 0.98;
    utterance.onstart = () => setStatus("Speaking");
    utterance.onend = () => setStatus("Ready to listen");
    utterance.onerror = () => setStatus("Ready to listen");
    window.speechSynthesis.speak(utterance);
  }

  function toggleListening() {
    if (!recognitionRef.current || isBusy || voiceUnavailable) {
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      return;
    }

    setError("");
    window.speechSynthesis.cancel();
    recognitionRef.current.lang = languageRef.current;
    try {
      recognitionRef.current.start();
    } catch {
      setError("Voice input could not start. Use the text box below or retry voice input.");
      setStatus("Voice input unavailable · type below");
      setVoiceUnavailable(true);
    }
  }

  function retryVoice() {
    recognitionRef.current?.abort();
    setVoiceUnavailable(false);
    setError("");
    setStatus("Ready to listen");
  }

  async function sendTurn(text: string) {
    const message = text.trim();
    if (!message || isBusy) {
      return;
    }

    const assistantId = messageId();
    assistantMessageIdRef.current = assistantId;
    setMessages((current) => [
      ...current,
      { id: messageId(), role: "user", text: message },
      { id: assistantId, role: "assistant", text: "" },
    ]);
    setTypedMessage("");
    setInterimTranscript("");
    setIsBusy(true);
    setError("");
    setStatus("Thinking…");

    try {
      const response = await fetch("/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callId: callIdRef.current,
          message,
          language: languageRef.current,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`The receptionist returned HTTP ${response.status}.`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assistantText = "";

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() ?? "";

        for (const event of events) {
          const dataLine = event
            .split(/\r?\n/)
            .find((line) => line.startsWith("data:"));
          if (!dataLine) continue;

          const payload = JSON.parse(dataLine.slice(5).trim()) as {
            callId?: string;
            text?: string;
            message?: string;
            bookingId?: string;
            bookingCode?: string;
            roomType?: string;
            checkIn?: string;
            checkOut?: string;
            guests?: number;
            total?: number;
            advanceDue?: number;
          };

          const eventType = event.split(/\r?\n/).find((line) => line.startsWith("event:"))?.slice(6).trim();
          if (eventType === "booking" && payload.bookingId && payload.roomType && payload.checkIn && payload.checkOut) {
            setBookingCard({
              bookingId: payload.bookingId,
              bookingCode: payload.bookingCode,
              roomType: payload.roomType,
              checkIn: payload.checkIn,
              checkOut: payload.checkOut,
              guests: payload.guests ?? 0,
              total: payload.total ?? 0,
              advanceDue: payload.advanceDue ?? 0,
            });
          }

          if (payload.callId) {
            callIdRef.current = payload.callId;
            setCallId(payload.callId);
          }

          if (payload.text) {
            assistantText += payload.text;
            setMessages((current) =>
              current.map((item) =>
                item.id === assistantId
                  ? { ...item, text: assistantText }
                  : item,
              ),
            );
          }

          if (event.startsWith("event: error")) {
            throw new Error(payload.message ?? "The receptionist could not respond.");
          }
        }

        if (done) break;
      }

      if (assistantText) {
        speak(assistantText);
      } else {
        setStatus("Ready to listen");
      }
    } catch (caughtError) {
      const message =
        caughtError instanceof Error ? caughtError.message : "The turn failed.";
      setError(message);
      setStatus("Ready to listen");
      setMessages((current) => current.filter((item) => item.id !== assistantId));
    } finally {
      setIsBusy(false);
    }
  }

  function submitTypedMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendTurn(typedMessage);
  }

  return (
    <main className="call-shell">
      <header className="call-header">
        <div>
            <p className="eyebrow">{mode === "room" ? "Ramanji in-room concierge" : "Resort AI Voice Agent"}</p>
            <h1>{mode === "room" ? "How can we help from your room?" : "How can we make your stay memorable?"}</h1>
        </div>
        <label className="language-control">
          <span>Language</span>
          <select
            value={language}
            onChange={(event) => setLanguage(event.target.value as Language)}
            disabled={isBusy || isListening}
          >
            {languageOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </header>

      <DeluxeRoomPreview />

      <ServiceRequestPanel callId={callId} language={language} />

      {mode === "public" && <RoomQrConcierge />}

      <section className="voice-card" aria-label="Resort receptionist call">
        <div className="status-line">
          <span className={`status-dot ${isBusy ? "status-dot-busy" : ""}`} />
          <span>{status}</span>
          {(!speechSupported || voiceUnavailable) && <span className="status-note">Use the text box below</span>}
        </div>

        <div className="transcript" aria-live="polite">
          {messages.length === 0 && !interimTranscript && (
            <p className="empty-transcript">
              Tap the microphone and ask about rooms, dates, or your stay.
            </p>
          )}
          {messages.map((message) => (
            <article key={message.id} className={`message message-${message.role}`}>
              <span className="message-label">
                {message.role === "user" ? "You" : "Resort receptionist"}
              </span>
              <p>{message.text || "…"}</p>
            </article>
          ))}
          {interimTranscript && (
            <article className="message message-interim">
              <span className="message-label">Listening</span>
              <p>{interimTranscript}</p>
            </article>
          )}
        </div>

        {bookingCard && (
          <article className="booking-card" aria-label="Booking confirmation card">
            <span className="message-label">Booking confirmation</span>
            <strong>{bookingCard.bookingCode ?? bookingCard.bookingId}</strong>
            <span>{bookingCard.roomType} · {bookingCard.guests} guests</span>
            <span>{bookingCard.checkIn} to {bookingCard.checkOut}</span>
            <span>Total INR {bookingCard.total.toLocaleString("en-IN")} · Advance INR {bookingCard.advanceDue.toLocaleString("en-IN")}</span>
          </article>
        )}

        {error && <p className="error-message" role="alert">{error}</p>}

        {voiceUnavailable && speechSupported && (
          <div className="voice-retry">
            <button type="button" onClick={retryVoice}>Retry voice input</button>
            <span>Or continue with typed input below.</span>
          </div>
        )}

        <div className="voice-controls">
          <button
            className={`mic-button ${isListening ? "mic-button-active" : ""}`}
            type="button"
            onClick={toggleListening}
            disabled={!speechSupported || isBusy || voiceUnavailable}
            aria-label={isListening ? "Stop listening" : "Start listening"}
          >
            <span className="mic-icon" aria-hidden="true">{isListening ? "■" : "●"}</span>
            <span>{voiceUnavailable ? "Voice input unavailable" : isListening ? "Stop listening" : "Tap to speak"}</span>
          </button>
          <p className="interrupt-note">Starting to speak stops the receptionist audio.</p>
        </div>

        <form className="text-form" onSubmit={submitTypedMessage}>
          <label className="sr-only" htmlFor="typed-message">Type a message</label>
          <input
            id="typed-message"
            value={typedMessage}
            onChange={(event) => setTypedMessage(event.target.value)}
            placeholder="Or type your question here…"
            disabled={isBusy}
          />
          <button type="submit" disabled={isBusy || !typedMessage.trim()}>
            Send
          </button>
        </form>
      </section>

      <footer className="privacy-note">
        Demo environment · Do not enter real guest payment or identity details.
      </footer>
    </main>
  );
}
