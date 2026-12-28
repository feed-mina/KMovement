import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useSessionStore } from '@kride/core';
import LanguageChatNativeScreen from '../screens/LanguageChatNativeScreen';
import { askLanguageChat, buildChatMessage, readChatStream, type ChatTurn } from '../languageChat';

const API = 'https://api.example';
const bytes = (text: string) => new TextEncoder().encode(text);
const piece = (content: string) => `data: ${JSON.stringify({ content })}\n\n`;

/** An answer the test writes piece by piece, like the server does. */
const liveAnswer = (signal?: AbortSignal | null) => {
  let write!: (text: string) => void;
  let close!: () => void;
  const cancelled = jest.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      write = (text) => controller.enqueue(bytes(text));
      close = () => controller.close();
      signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
    },
    cancel: cancelled,
  });
  return { response: { ok: true, status: 200, body } as unknown as Response, write, close, cancelled };
};
const wholeAnswer = (chunks: Array<string | Uint8Array>) =>
  ({
    ok: true,
    status: 200,
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(typeof chunk === 'string' ? bytes(chunk) : chunk));
        controller.close();
      },
    }),
  }) as unknown as Response;
const refused = (status: number) => ({ ok: false, status, json: async () => ({}) }) as unknown as Response;

const realFetch = global.fetch;
const serve = (answer: (url: string, init: RequestInit) => Response | Promise<Response>) => {
  const mock = jest.fn(async (url: string, init: RequestInit = {}) => answer(url, init));
  global.fetch = mock as unknown as typeof fetch;
  return mock;
};
const sentBody = (mock: jest.Mock, call: number) => JSON.parse(mock.mock.calls[call][1].body);

beforeEach(async () => {
  await useSessionStore.getState().setSession({ accessToken: 'tok', refreshToken: 'r1', userSqno: 7 });
});
afterEach(async () => {
  global.fetch = realFetch;
  jest.useRealTimers();
  await act(async () => {
    await useSessionStore.getState().clearSession();
  });
});

describe('reading the answer', () => {
  it('puts together pieces cut anywhere, even inside a Japanese letter', async () => {
    const whole = bytes(`${piece('こん').replace(/\n/g, '\r\n')}${piece('にちは')}data: [DONE]\n\n`);
    const chunks = Array.from(whole, (byte) => new Uint8Array([byte]));
    const got: string[] = [];
    await readChatStream(wholeAnswer(chunks), (text) => got.push(text));
    expect(got).toEqual(['こん', 'にちは']);
  });

  it.each([
    ['the connection ends early', [piece('Hi')], '답변이 중간에 끊겼어요. 다시 시도해 주세요.'],
    ['the server reports a problem', ['data: {"error":"generation_failed"}\n\n'], '답변을 쓰다가 문제가 생겼어요. 다시 시도해 주세요.'],
    ['the answer is not what we expect', ['data: <html>\n\n'], '답변을 받지 못했어요. 잠시 후 다시 시도해 주세요.'],
  ])('says so when %s', async (_name, chunks, message) => {
    await expect(readChatStream(wholeAnswer(chunks), jest.fn())).rejects.toThrow(message);
  });
});

describe('asking', () => {
  const turn = (id: number, answer: string): ChatTurn => ({ id, question: `Q${id}`, answer, status: 'done' });

  it('sends the last two answered turns along, as the web does', () => {
    expect(buildChatMessage([], 'Hello')).toBe('Hello');
    expect(buildChatMessage([turn(1, 'A1'), turn(2, 'A2'), turn(3, ''), turn(4, 'A4')], 'Now')).toBe(
      'Previous conversation:\nuser: Q2\nassistant: A2\nuser: Q4\nassistant: A4\nCurrent message: Now',
    );
    // The server refuses anything over 4000 letters.
    expect(buildChatMessage([turn(1, 'x'.repeat(9000))], 'y'.repeat(1500)).length).toBeLessThan(4000);
  });

  it('gives up after two minutes without an answer', async () => {
    jest.useFakeTimers();
    serve((_url, init) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))));
    const asked = askLanguageChat({ apiBase: API, language: 'en', message: 'Hi', signal: new AbortController().signal, onText: jest.fn() });
    const outcome = expect(asked).rejects.toThrow('답변이 늦어져서 멈췄어요. 다시 시도해 주세요.');
    await jest.advanceTimersByTimeAsync(120_000);
    await outcome;
  });
});

describe('LanguageChatNativeScreen', () => {
  const open = (language: 'en' | 'ja' | 'ko' = 'en') => render(<LanguageChatNativeScreen apiBase={API} initialLanguage={language} />);
  const type = (label: string, text: string) => {
    fireEvent.changeText(screen.getByLabelText(label), text);
    fireEvent.press(screen.getByText('전송'));
  };

  it('shows the answer while it is being written, with the login attached', async () => {
    const answer = liveAnswer();
    const mock = serve(() => answer.response);
    open();
    fireEvent.press(screen.getByText('How can I order an iced americano?'));
    expect(await screen.findByText('답변을 쓰는 중…')).toBeTruthy();
    await act(async () => answer.write(piece('You can say ')));
    expect(await screen.findByText('You can say')).toBeTruthy();
    await act(async () => answer.write(piece('"One iced americano, please."')));
    expect(await screen.findByText('You can say "One iced americano, please."')).toBeTruthy();
    expect(screen.getByText('멈추기')).toBeTruthy();
    await act(async () => answer.write('data: [DONE]\n\n'));
    expect(await screen.findByText('전송')).toBeTruthy();

    const [url, init] = mock.mock.calls[0];
    expect(url).toBe(`${API}/api/kride/chat/stream`);
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', headers: { Authorization: 'Bearer tok' } });
    expect(sentBody(mock, 0)).toEqual({ message: 'How can I order an iced americano?', language: 'en' });
  });

  it('stops at once, keeps what was written, and can ask again', async () => {
    let first: ReturnType<typeof liveAnswer> | undefined;
    const mock = serve((_url, init) => {
      if (first) return wholeAnswer([piece('Second try'), 'data: [DONE]\n\n']);
      first = liveAnswer(init.signal);
      return first.response;
    });
    open();
    type('영어 메시지', ' Hello ');
    await waitFor(() => expect(first).toBeTruthy());
    await act(async () => first?.write(piece('Half an ans')));
    expect(await screen.findByText('Half an ans')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText('멈추기'));
    });
    expect((mock.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(true);
    expect(screen.getByText('답변을 멈췄어요.')).toBeTruthy();
    expect(screen.getByText('Half an ans')).toBeTruthy();

    fireEvent.press(screen.getByText('다시 시도'));
    expect(await screen.findByText('Second try')).toBeTruthy();
    expect(screen.queryByText('Half an ans')).toBeNull();
    expect(screen.getAllByText('Hello')).toHaveLength(1);
    expect(sentBody(mock, 1)).toEqual({ message: 'Hello', language: 'en' });
  });

  it('explains a failure and offers another try only when it can help', async () => {
    const mock = serve(() => refused(mock.mock.calls.length === 1 ? 429 : 403));
    open('ko');
    type('한국어 메시지', '안녕하세요');
    expect(await screen.findByText('오늘 쓸 수 있는 AI 횟수를 다 썼어요. 잠시 후 다시 시도해 주세요.')).toBeTruthy();
    fireEvent.press(screen.getByText('다시 시도'));
    expect(await screen.findByText('지금은 허용된 시험 계정만 AI 채팅을 쓸 수 있어요.')).toBeTruthy();
    expect(screen.queryByText('다시 시도')).toBeNull();
  });

  it('keeps each language apart and brings the conversation back', async () => {
    const mock = serve((_url, init) => wholeAnswer([piece(`answer in ${JSON.parse(String(init.body)).language}`), 'data: [DONE]\n\n']));
    open('ja');
    fireEvent.press(screen.getByText('このグッズはいくらですか？'));
    expect(await screen.findByText('answer in ja')).toBeTruthy();
    fireEvent.press(screen.getByText('한국어'));
    fireEvent.press(screen.getByText('이 굿즈 얼마예요?'));
    expect(await screen.findByText('answer in ko')).toBeTruthy();
    expect(screen.queryByText('answer in ja')).toBeNull();
    expect(sentBody(mock, 1)).toEqual({ message: '이 굿즈 얼마예요?', language: 'ko' });
    fireEvent.press(screen.getByText('일본어'));
    expect(screen.getByText('answer in ja')).toBeTruthy();
  });

  it('asks before ending the conversation', async () => {
    serve(() => wholeAnswer([piece('Sure'), 'data: [DONE]\n\n']));
    open();
    type('영어 메시지', 'Hello');
    fireEvent.press(await screen.findByText('대화 종료'));
    fireEvent.press(screen.getByText('계속하기'));
    expect(screen.getByText('Sure')).toBeTruthy();
    fireEvent.press(screen.getByText('대화 종료'));
    fireEvent.press(screen.getByText('종료'));
    expect(screen.queryByText('Sure')).toBeNull();
    expect(screen.getByText('How can I order an iced americano?')).toBeTruthy();
  });

  it('stops the answer when the person leaves the screen', async () => {
    const mock = serve((_url, init) => liveAnswer(init.signal).response);
    const view = open();
    type('영어 메시지', 'Hello');
    await waitFor(() => expect(mock).toHaveBeenCalled());
    view.unmount();
    expect((mock.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(true);
  });
});
