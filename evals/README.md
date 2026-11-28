# Evaluation harness

The evaluator contains 12 caller scenarios covering availability, confirmation
guards, pricing, policy retrieval, languages, add-ons, and human escalation.

Run the offline contract and retrieval evaluation with:

```bash
pnpm eval
```

This mode does not call Groq and does not create bookings. It verifies that the
expected tools exist, that resort questions retrieve content, and that retrieval
latency is recorded per scenario.

The live voice flow still needs manual production rehearsal because browser
speech recognition, speech synthesis, the LLM response, and human handoff are
external runtime behaviors.
