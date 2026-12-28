import { authFetch } from '@kride/core';

/**
 * AI language chat: the same request, address and answer format as the web
 * (metadata-project LanguageChatScreen.tsx, lib/kride/consumeChatStream.ts).
 * The server answers in pieces (server-sent events), so the text appears while
 * the AI is still writing. Expo's fetch gives the app a readable body for that.
 */

export type ChatLanguage = 'en' | 'ja' | 'ko';

export const CHAT_SCREENS: Record<string, ChatLanguage> = {
  AI_ENGLISH_CHAT_PAGE: 'en',
  AI_JAPANESE_CHAT_PAGE: 'ja',
  AI_KOREAN_CHAT_PAGE: 'ko',
};

/** Longest message the person can type, as on the web. */
export const MESSAGE_LIMIT = 1500;
/** The server gives up at 110 seconds; a little longer here lets its own answer arrive first. */
const TIMEOUT_MS = 120_000;
/** How much of the conversation goes along with a new message, as on the web: 4 messages, 2000 letters. */
const HISTORY_TURNS = 2;
const HISTORY_LETTERS = 2000;

export type ChatTurn = {
  id: number;
  question: string;
  answer: string;
  status: 'writing' | 'done' | 'stopped' | 'failed';
  error?: string;
  /** False when asking again cannot help, such as an account that may not use the AI. */
  canRetry?: boolean;
};

/** A failure whose message is written for the person using the app. */
export class ChatFailure extends Error {
  constructor(message: string, public canRetry = true) {
    super(message);
  }
}

/** The earlier answered turns and the new question, in the shape the web sends. */
export const buildChatMessage = (earlier: ChatTurn[], question: string): string => {
  const history = earlier
    .filter((turn) => turn.answer)
    .slice(-HISTORY_TURNS)
    .map((turn) => `user: ${turn.question}\nassistant: ${turn.answer}`)
    .join('\n')
    .slice(-HISTORY_LETTERS);
  return history ? `Previous conversation:\n${history}\nCurrent message: ${question}` : question;
};

const refusal = (status: number): ChatFailure => {
  if (status === 401) return new ChatFailure('로그인이 끝났어요. 다시 로그인해 주세요.', false);
  if (status === 403) return new ChatFailure('지금은 허용된 시험 계정만 AI 채팅을 쓸 수 있어요.', false);
  if (status === 429) return new ChatFailure('오늘 쓸 수 있는 AI 횟수를 다 썼어요. 잠시 후 다시 시도해 주세요.');
  if (status === 503) return new ChatFailure('답변 서비스를 준비하고 있어요. 잠시 후 다시 시도해 주세요.');
  if (status === 504) return new ChatFailure('답변이 늦어져서 멈췄어요. 다시 시도해 주세요.');
  return new ChatFailure('답변을 받지 못했어요. 잠시 후 다시 시도해 주세요.');
};

/** Reads the answer piece by piece until the server's [DONE]. Pieces can be cut anywhere, even inside a letter. */
export const readChatStream = async (response: Response, onText: (text: string) => void): Promise<void> => {
  if (!response.body) throw refusal(502);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        const raw = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n');
        if (!raw) continue;
        if (raw === '[DONE]' || raw === '"[DONE]"') return;
        let data: { content?: unknown; error?: unknown } | null;
        try {
          data = JSON.parse(raw);
        } catch {
          throw refusal(502);
        }
        if (data?.error) throw new ChatFailure('답변을 쓰다가 문제가 생겼어요. 다시 시도해 주세요.');
        if (typeof data?.content === 'string') onText(data.content);
      }
      if (done) throw new ChatFailure('답변이 중간에 끊겼어요. 다시 시도해 주세요.');
    }
  } finally {
    // Also on early exits: tells the server to stop writing.
    void reader.cancel().catch(() => undefined);
  }
};

type Ask = {
  apiBase: string;
  language: ChatLanguage;
  message: string;
  /** Aborted when the person presses 멈추기 or leaves the screen. */
  signal: AbortSignal;
  onText: (text: string) => void;
};

/** Sends one message and hands over the answer as it arrives. Throws a ChatFailure, or anything once `signal` is aborted. */
export const askLanguageChat = async ({ apiBase, language, message, signal, onText }: Ask): Promise<void> => {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal.aborted) stop();
  signal.addEventListener('abort', stop);
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    stop();
  }, TIMEOUT_MS);
  try {
    const response = await authFetch(`${apiBase}/api/kride/chat/stream`, {
      method: 'POST',
      // The server reads a cookie before the login header; a leftover one could be someone else's.
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ message, language }),
      signal: controller.signal,
    });
    if (!response.ok) throw refusal(response.status);
    await readChatStream(response, (text) => {
      if (!controller.signal.aborted) onText(text);
    });
  } catch (error) {
    if (late) throw refusal(504);
    if (error instanceof ChatFailure) throw error;
    throw new ChatFailure('인터넷 연결을 확인하고 다시 시도해 주세요.');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
};
