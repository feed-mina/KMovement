import { act, renderHook } from '@testing-library/react';
import { consumeChatStream } from '@/lib/kride/consumeChatStream';
import { useKrideChatStream } from '@/lib/hooks/useKrideChatStream';

jest.mock('@/lib/analytics/dataLayer', () => ({ trackEvent: jest.fn() }));
const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; jest.useRealTimers(); });

function response(chunks: string[]) {
  const reader = {
    read: jest.fn(async () => chunks.length
      ? { done: false, value: new TextEncoder().encode(chunks.shift()!) }
      : { done: true, value: undefined }),
    cancel: jest.fn(async () => undefined), releaseLock: jest.fn(),
  };
  return { reader, value: { ok: true, status: 200, body: { getReader: () => reader } } as unknown as Response };
}

it('keeps a course question read-only and forwards its locale and signed context',async()=>{
  global.fetch=jest.fn().mockResolvedValue(response(['data: {"content":"answer"}\n\ndata: [DONE]\n\n']).value);
  const {result}=renderHook(()=>useKrideChatStream({courseContext:'signed-course',responseLocale:'ja'}));
  await act(async()=>{await result.current.send('이 코스의 두 번째 장소를 설명해 줘')});
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const [url,init]=(global.fetch as jest.Mock).mock.calls[0];
  expect(url).toBe('/api/kride/chat/stream');
  expect(JSON.parse(init.body)).toMatchObject({intent:'qa',responseLocale:'ja',courseContext:'signed-course'});
});

it('handles split CRLF, multiline JSON, heartbeats and exactly one completion', async () => {
  const r = response([': heartbeat\r\n\r\ndata: {"content":\r\n', 'data: "서울"}\r\n\r', '\ndata: [DONE]\r\n\r\ndata: {"content":"late"}\n\n']);
  const chunks: string[] = [];
  await consumeChatStream(r.value, new AbortController().signal, text => chunks.push(text));
  expect(chunks).toEqual(['서울']);
  expect(r.reader.cancel).toHaveBeenCalledTimes(1);
  expect(r.reader.releaseLock).toHaveBeenCalledTimes(1);
});

it.each([
  ['data: {"content":"partial"}\n\n', '중간에 끊겼습니다'],
  ['data: not-json\n\n', '형식'],
  ['data: {"error":"private upstream details"}\n\n', '생성 중 오류'],
])('rejects incomplete or invalid streams and releases the reader', async (body, error) => {
  const r = response([body]);
  await expect(consumeChatStream(r.value, new AbortController().signal, () => {})).rejects.toThrow(error);
  expect(r.reader.releaseLock).toHaveBeenCalled();
});

it.each([[401, '로그인'], [429, '한도']])('shows an actionable HTTP %s error', async (status, message) => {
  await expect(consumeChatStream({ ok: false, status } as Response, new AbortController().signal, () => {})).rejects.toThrow(String(message));
});

it('does not allow a cancelled request to change a new answer or loading state', async () => {
  let rejectOld!: (error: Error) => void;
  let resolveNew!: (value: Response) => void;
  const old = new Promise<Response>((_, reject) => { rejectOld = reject; });
  const next = new Promise<Response>(resolve => { resolveNew = resolve; });
  global.fetch = jest.fn().mockReturnValueOnce(old).mockReturnValueOnce(next);
  const { result } = renderHook(() => useKrideChatStream({ forceStream: true }));
  let first!: Promise<void>; let second!: Promise<void>;
  act(() => { first = result.current.send('first'); });
  act(() => { result.current.abort(); });
  act(() => { second = result.current.send('second'); });
  await act(async () => { rejectOld(new DOMException('Cancelled', 'AbortError')); await first; });
  expect(result.current.isLoading).toBe(true);
  await act(async () => { resolveNew(response(['data: {"content":"new only"}\n\ndata: [DONE]\n\n']).value); await second; });
  expect(result.current.messages.map(m => m.text)).toEqual(['first', '', 'second', 'new only']);
  expect(result.current.messages.every(m => !m.streaming)).toBe(true);
});

it('admits only one send in the same render and aborts on unmount', async () => {
  let signal!: AbortSignal;
  global.fetch = jest.fn((_url, init) => { signal = init!.signal!; return new Promise<Response>(() => {}); });
  const { result, unmount } = renderHook(() => useKrideChatStream());
  act(() => { void result.current.send('hello'); void result.current.send('again'); });
  expect(global.fetch).toHaveBeenCalledTimes(1);
  unmount();
  expect(signal.aborted).toBe(true);
});

it('routes recommendations to the authenticated CPU proxy and publishes source-bearing markers',async()=>{
 const poi={id:'a',name:'서울 장소',lat:37.5,lng:127,sourceUrl:'https://example.test/a'};
 global.fetch=jest.fn().mockResolvedValue({ok:true,json:async()=>({intent:'recommend',reply:'참고 장소',pois:[poi]})});
 const listener=jest.fn();window.addEventListener('kride-chat-update',listener);
 const {result}=renderHook(()=>useKrideChatStream());
 await act(async()=>{await result.current.send('서울 장소 추천')});
 expect(global.fetch).toHaveBeenCalledWith('/api/kride/chat',expect.anything());
 expect(result.current.messages[1].sources).toEqual([poi]);
 expect(listener).toHaveBeenCalled();window.removeEventListener('kride-chat-update',listener);
});

it('accepts structured source frames and retries only after an explicit request',async()=>{
 const source={id:'a',name:'공개 장소',sourceUrl:'https://example.test/a'};
 global.fetch=jest.fn().mockResolvedValueOnce({ok:false,status:503}).mockResolvedValueOnce(response(['data: '+JSON.stringify({sources:[source]})+'\n\ndata: {"content":"답변"}\n\ndata: [DONE]\n\n']).value);
 const {result}=renderHook(()=>useKrideChatStream());
 await act(async()=>{await result.current.send('어디인가요?')});
 expect(global.fetch).toHaveBeenCalledTimes(1);
 await act(async()=>{await result.current.retry()});
 expect(global.fetch).toHaveBeenCalledTimes(2);
 expect(result.current.messages[3].sources).toEqual([source]);
});

it('shows a readable sentence when the course server answers with an object detail',async()=>{
 global.fetch=jest.fn().mockResolvedValue({ok:false,status:422,json:async()=>({detail:{code:'visit_date_required',message:'방문할 날짜를 선택해 주세요.'}})});
 const {result}=renderHook(()=>useKrideChatStream({contextOverride:{}}));
 await act(async()=>{await result.current.send('서울 당일치기 코스 짜줘')});
 expect(result.current.error).toBe('방문할 날짜를 선택해 주세요.');
 expect(result.current.messages[1].error).toBe('방문할 날짜를 선택해 주세요.');
 expect(JSON.stringify(result.current.messages)).not.toContain('[object Object]');
});

it('never shows [object Object] for FastAPI validation lists',async()=>{
 global.fetch=jest.fn().mockResolvedValue({ok:false,status:422,json:async()=>({detail:[{loc:['body','budget'],msg:'bad'}]})});
 const {result}=renderHook(()=>useKrideChatStream({contextOverride:{}}));
 await act(async()=>{await result.current.send('서울 코스 짜줘')});
 expect(result.current.error).toBe('요청 조건을 확인해 주세요.');
});

it('asks for explicit consent instead of failing, and resends only after the user agrees',async()=>{
 global.fetch=jest.fn()
  .mockResolvedValueOnce({ok:false,status:422,json:async()=>({detail:{code:'consent_required',message:'동의 필요'}})})
  .mockResolvedValueOnce({ok:true,json:async()=>({intent:'itinerary',reply:'코스',itinerary:{days:[{morning:{places:[{name:'경복궁'}]}}]}})});
 const {result}=renderHook(()=>useKrideChatStream({contextOverride:{}}));
 await act(async()=>{await result.current.send('서울 당일치기 코스 짜줘')});
 expect(result.current.needsConsent).toBe(true);
 expect(result.current.error).toBeNull();
 expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body).acknowledgeUnverifiedConditions).toBeUndefined();
 await act(async()=>{await result.current.retryWithConsent()});
 expect(JSON.parse((global.fetch as jest.Mock).mock.calls[1][1].body)).toMatchObject({message:'서울 당일치기 코스 짜줘',acknowledgeUnverifiedConditions:true});
 expect(result.current.needsConsent).toBe(false);
});
