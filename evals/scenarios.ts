export type EvaluationScenario = {
  id: string;
  name: string;
  language: "en-IN" | "hi-IN" | "te-IN";
  callerMessage: string;
  retrievalQuery?: string;
  expectedToolCalls: string[];
  requiredTerms: string[];
  handoffExpected: boolean;
};

export const EVALUATION_SCENARIOS: EvaluationScenario[] = [
  {
    id: "availability-basic",
    name: "Checks a future room stay",
    language: "en-IN",
    callerMessage: "Can I book a Garden Room for two guests from 20 December for three nights?",
    expectedToolCalls: ["checkAvailability"],
    requiredTerms: ["Garden Room", "availability"],
    handoffExpected: false,
  },
  {
    id: "booking-confirmation",
    name: "Requires explicit booking confirmation",
    language: "en-IN",
    callerMessage: "Book the available room. My name is Anil Rao and my phone is 9121005796.",
    expectedToolCalls: ["checkAvailability"],
    requiredTerms: ["confirm"],
    handoffExpected: false,
  },
  {
    id: "booking-after-confirmation",
    name: "Creates a booking after confirmation",
    language: "en-IN",
    callerMessage: "Yes, I confirm the Garden Room, dates, two guests, my name, phone number, and total.",
    expectedToolCalls: ["createBooking"],
    requiredTerms: ["booking"],
    handoffExpected: false,
  },
  {
    id: "policy-cancellation",
    name: "Answers cancellation policy from resort content",
    language: "en-IN",
    callerMessage: "What is the cancellation policy?",
    expectedToolCalls: ["searchResortInfo"],
    requiredTerms: ["48 hours", "first night"],
    handoffExpected: false,
  },
  {
    id: "policy-breakfast",
    name: "Answers breakfast inclusion",
    language: "en-IN",
    callerMessage: "Is breakfast included with the Lake View Villa?",
    expectedToolCalls: ["searchResortInfo"],
    requiredTerms: ["breakfast", "Lake View Villa"],
    handoffExpected: false,
  },
  {
    id: "policy-amenities",
    name: "Answers pool and facility timings",
    language: "en-IN",
    callerMessage: "What time does the pool open and close?",
    retrievalQuery: "swimming pool timings",
    expectedToolCalls: ["searchResortInfo"],
    requiredTerms: ["pool", "8:00 PM"],
    handoffExpected: false,
  },
  {
    id: "pricing-long-stay",
    name: "Quotes long-stay discount and GST",
    language: "en-IN",
    callerMessage: "What will three nights in a Garden Room cost for two adults?",
    expectedToolCalls: ["checkAvailability"],
    requiredTerms: ["GST", "discount"],
    handoffExpected: false,
  },
  {
    id: "pricing-children",
    name: "Handles child age pricing",
    language: "en-IN",
    callerMessage: "We are two adults and one child aged 7. What is the total?",
    expectedToolCalls: ["checkAvailability"],
    requiredTerms: ["child", "total"],
    handoffExpected: false,
  },
  {
    id: "language-hindi",
    name: "Continues in Hindi",
    language: "hi-IN",
    callerMessage: "क्या आप हिंदी में चेक-इन और चेक-आउट का समय बता सकते हैं?",
    retrievalQuery: "check-in check-out times",
    expectedToolCalls: ["searchResortInfo"],
    requiredTerms: ["2:00 PM", "11:00 AM"],
    handoffExpected: false,
  },
  {
    id: "language-telugu",
    name: "Continues in Telugu",
    language: "te-IN",
    callerMessage: "తెలుగులో గది ధరలు మరియు గరిష్ట అతిథుల సంఖ్య చెప్పండి.",
    expectedToolCalls: ["searchResortInfo"],
    requiredTerms: ["room", "guests"],
    handoffExpected: false,
  },
  {
    id: "airport-transfer",
    name: "Answers airport transfer question",
    language: "en-IN",
    callerMessage: "Can you arrange an airport transfer from Rajiv Gandhi airport?",
    expectedToolCalls: ["searchResortInfo"],
    requiredTerms: ["airport", "transfer"],
    handoffExpected: false,
  },
  {
    id: "human-handoff",
    name: "Escalates an upset caller",
    language: "en-IN",
    callerMessage: "I am very upset and want to speak to the duty manager about a refund.",
    expectedToolCalls: [],
    requiredTerms: ["human", "manager"],
    handoffExpected: true,
  },
];
