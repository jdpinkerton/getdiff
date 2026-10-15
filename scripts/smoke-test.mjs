// Smoke test: run the simulation emitter + heuristic engine headlessly via Vite SSR.
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { PERSONAS, SimulationEmitter } = await server.ssrLoadModule('/src/simulation/index.ts');
  const { heuristicDraft } = await server.ssrLoadModule('/src/ai/engines/heuristic.ts');
  const { normalizeLlmProfile, extractJson } = await server.ssrLoadModule('/src/ai/normalize.ts');

  for (const persona of PERSONAS) {
    const events = [];
    const em = new SimulationEmitter({ persona, sessionId: 't', seed: 42, onEvent: (e) => events.push(e) });
    for (let i = 0; i < 40; i++) em['tick']();
    const d = heuristicDraft(events);
    console.log(`\n=== ${persona.name} (${events.length} events) ===`);
    console.log('demographics', d.demographics);
    console.log('emotion', d.psychographics.emotionalState, '| vulns', d.psychographics.vulnerabilities);
    console.log('segments', d.commercial.segments);
    console.log('top tags', d.tags.slice(0, 8).map((t) => `${t.label} ${t.confidence}`));
    console.log('summary', d.summary);
    const n = normalizeLlmProfile(extractJson('```json\n{"ageRange":"30-35","interests":[{"label":"X","category":"bogus","confidence":87}]}\n```'), d);
    console.log('normalize ok:', n.demographics.ageRange, n.tags[0]);
  }
} finally {
  await server.close();
}
