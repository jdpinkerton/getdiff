/**
 * Minimal ambient types for Chrome's built-in Prompt API (Gemini Nano).
 * https://developer.chrome.com/docs/ai/prompt-api
 * Only the surface getdiff uses is declared.
 */

type LanguageModelAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface LanguageModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface LanguageModelExpected {
  type: 'text';
  languages?: string[];
}

interface LanguageModelMonitor extends EventTarget {
  addEventListener(
    type: 'downloadprogress',
    listener: (e: Event & { loaded: number; total?: number }) => void,
  ): void;
}

interface LanguageModelCreateOptions {
  initialPrompts?: LanguageModelMessage[];
  temperature?: number;
  topK?: number;
  expectedInputs?: LanguageModelExpected[];
  expectedOutputs?: LanguageModelExpected[];
  signal?: AbortSignal;
  monitor?: (m: LanguageModelMonitor) => void;
}

interface LanguageModelPromptOptions {
  responseConstraint?: object;
  signal?: AbortSignal;
}

interface LanguageModelSession {
  prompt(input: string, options?: LanguageModelPromptOptions): Promise<string>;
  clone(options?: { signal?: AbortSignal }): Promise<LanguageModelSession>;
  destroy(): void;
}

interface LanguageModelStatic {
  availability(options?: Omit<LanguageModelCreateOptions, 'initialPrompts' | 'monitor' | 'signal'>): Promise<LanguageModelAvailability>;
  create(options?: LanguageModelCreateOptions): Promise<LanguageModelSession>;
}

// eslint-disable-next-line no-var
declare var LanguageModel: LanguageModelStatic | undefined;
