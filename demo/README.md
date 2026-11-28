# Ramanji Resort Demo Script

This script demonstrates the working receptionist flow in approximately three
minutes. Use a staging database for any booking that creates a real row.

## Preflight checklist

- Start the app with `pnpm dev` or open the deployed URL.
- Confirm `/api/health` returns HTTP 200.
- Open the owner dashboard in a second tab.
- Use Chrome or Edge with microphone permission enabled.
- Use headphones to prevent speech feedback.
- Confirm the selected language is English first.
- Use a future date covered by the seeded inventory.
- Do not use a real guest's personal information during rehearsal.

## Three-minute run

### 0:00 — Opening and availability

Say:

> Hello, I need a Garden Room for two adults from December 20 to December 23.

Expected behavior:

- The assistant asks for any missing guest or contact information.
- It calls `checkAvailability`.
- It explains the three-night price, peak-season surcharge, long-stay discount,
  extra-person charges when applicable, and GST.

### 0:35 — Explicit confirmation guard

Say:

> My name is Demo Guest and my phone number is 9000000000. What is the final total?

Expected behavior:

- The assistant summarizes the room, dates, guests, guest name, contact, and total.
- It asks for explicit confirmation.
- It does not create a booking yet.

Then say:

> I confirm the room, dates, guests, my name, phone number, and total.

Expected behavior:

- It calls `createBooking` with `confirmed: true`.
- It reads the booking ID and confirmed total.
- The owner dashboard shows the new booking after its next refresh.

### 1:20 — Resort knowledge question

Say:

> What is the cancellation policy, and what time is breakfast?

Expected behavior:

- It calls `searchResortInfo`.
- It answers free cancellation up to 48 hours before check-in and the approved
  breakfast hours.
- It does not invent any additional policy.

### 1:45 — Interruption test

While the assistant is speaking, interrupt with:

> Stop. What time does the swimming pool close?

Expected behavior:

- Speech synthesis stops when the caller starts speaking.
- The assistant answers from the resort knowledge base: the pool closes at
  8:00 PM.

### 2:05 — Language switch

Change the selector to Hindi and ask:

> चेक-इन और चेक-आउट का समय क्या है?

Expected behavior:

- The call language changes to Hindi.
- The assistant continues in the selected language while using the approved
  check-in and check-out information.

### 2:30 — Dashboard proof

Switch to the dashboard tab and show:

- Confirmed booking count.
- Revenue total.
- Recent booking row.
- Last updated time.

## Manual handoff rehearsal

Say:

> I am upset about a refund and want to speak to the duty manager.

The approved behavior is to acknowledge the concern, avoid promising a refund,
and offer human assistance. The current dashboard can display queued handoffs,
but automatic handoff creation and email notification require the next backend
feature before this part can be presented as a fully automated demo.

## Recording checklist

- Record the browser window and microphone audio.
- Hide `.env.local`, API keys, and database credentials.
- Use only the Demo Guest details above.
- Capture the health check before the run.
- Capture the booking confirmation and dashboard update.
- Keep a backup recording of one complete successful run.
- If a live provider or microphone fails, use the typed input fallback and
  explain that the voice layer is being simulated.

## Reset after rehearsal

Use a staging database for repeatable demos. If a test booking must be removed,
cancel it through the booking flow with explicit confirmation; do not delete
production rows directly.
