import type { AiClient, AiTurn } from '../../src/modules/ai/ai.client.js';

export interface MockAi extends AiClient { configured: boolean; calls: { system: string; turns: AiTurn[] }[]; next: string | Error | null }
/** MOCKED Gemini: returns whatever the test queues. Proves grounding/validation/safety logic, NOT real Gemini behaviour. */
export function createMockAi(): MockAi {
  const m: MockAi = {
    configured: true, calls: [], next: null,
    isConfigured: () => m.configured,
    async generate(i) {
      m.calls.push(i);
      if (m.next instanceof Error) throw m.next;
      return m.next ?? JSON.stringify({ reply: 'Try our fresh mangoes.', recommendedBatchIds: [] });
    },
  };
  return m;
}

import type { ImageHost } from '../../src/modules/upload/upload.js';
export interface MockImageHost extends ImageHost { configured: boolean; uploads: number }
/** MOCKED ImgBB: records calls, returns a fixed https URL. */
export function createMockImageHost(): MockImageHost {
  const m: MockImageHost = { configured: true, uploads: 0, isConfigured: () => m.configured, async upload() { m.uploads++; return 'https://i.ibb.co/mock/image.jpg'; } };
  return m;
}
