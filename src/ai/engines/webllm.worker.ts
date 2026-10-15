import { WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm';

// Runs the WebLLM runtime off the main thread. All inference stays on-device.
const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg: MessageEvent) => handler.onmessage(msg);
