import { performance } from "node:perf_hooks";
import { AGENT_TOOLS } from "../lib/agent/tools";
import { retrieveResortInfo } from "../lib/rag/retrieve";
import { EVALUATION_SCENARIOS } from "./scenarios";

type EvaluationResult = {
  id: string;
  passed: boolean;
  stageMs: { retrieval?: number };
  failures: string[];
};

async function evaluateScenario(
  scenario: (typeof EVALUATION_SCENARIOS)[number],
): Promise<EvaluationResult> {
  const failures: string[] = [];
  const availableTools = new Set(AGENT_TOOLS.map((tool) => tool.function.name));

  for (const expectedTool of scenario.expectedToolCalls) {
    if (!availableTools.has(expectedTool)) {
      failures.push(`Missing expected tool: ${expectedTool}`);
    }
  }

  const stageMs: EvaluationResult["stageMs"] = {};
  if (scenario.expectedToolCalls.includes("searchResortInfo")) {
    const started = performance.now();
    const result = await retrieveResortInfo(
      scenario.retrievalQuery ?? scenario.callerMessage,
    );
    stageMs.retrieval = Math.round(performance.now() - started);
    const searchableText = result.text.toLocaleLowerCase();

    if (!result.found) failures.push("Knowledge retrieval returned no result.");
    for (const term of scenario.requiredTerms) {
      if (!searchableText.includes(term.toLocaleLowerCase())) {
        failures.push(`Retrieved content is missing term: ${term}`);
      }
    }
  }

  return {
    id: scenario.id,
    passed: failures.length === 0,
    stageMs,
    failures,
  };
}

async function run(): Promise<void> {
  const started = performance.now();
  const results = [];
  for (const scenario of EVALUATION_SCENARIOS) {
    results.push(await evaluateScenario(scenario));
  }

  const passed = results.filter((result) => result.passed).length;
  const failed = results.length - passed;
  const retrievalTimes = results
    .map((result) => result.stageMs.retrieval)
    .filter((value): value is number => value !== undefined);
  const averageRetrievalMs = retrievalTimes.length
    ? Math.round(retrievalTimes.reduce((sum, value) => sum + value, 0) / retrievalTimes.length)
    : 0;

  console.log(JSON.stringify({
    scenarios: results.length,
    passed,
    failed,
    passRate: `${Math.round((passed / results.length) * 100)}%`,
    averageRetrievalMs,
    totalMs: Math.round(performance.now() - started),
    results,
  }, null, 2));

  if (failed > 0) process.exitCode = 1;
}

run().catch((error: unknown) => {
  console.error("Evaluation failed:", error);
  process.exitCode = 1;
});
