import React from 'react';
import {act,render,screen,fireEvent,waitFor} from '@testing-library/react';
import LanguageChatScreen from '@/components/screens/LanguageChatScreen';
let mockAuth:any={isLoading:false,isLoggedIn:false,user:null};const mockConsume=jest.fn();
jest.mock('@/context/AuthContext',()=>({useAuth:()=>mockAuth}));
jest.mock('@/lib/kride/consumeChatStream',()=>({consumeChatStream:(...args:any[])=>mockConsume(...args)}));
beforeEach(()=>{mockAuth={isLoading:false,isLoggedIn:false,user:null};global.fetch=jest.fn().mockResolvedValue({});mockConsume.mockReset()});
test.each([['AI_ENGLISH_CHAT_PAGE','영어'],['AI_JAPANESE_CHAT_PAGE','일본어']])('opens %s for guests without paid requests',(screenId,name)=>{render(<LanguageChatScreen screenId={screenId} refId={null}/>);expect(screen.getByRole('heading',{name:name+' 채팅'})).toBeInTheDocument();expect(screen.getByRole('link',{name:'로그인하고 시작하기'})).toHaveAttribute('href',expect.stringContaining('returnTo='));expect(fetch).not.toHaveBeenCalled()});
test('language request, error, explicit retry and stop',async()=>{mockAuth={isLoading:false,isLoggedIn:true,user:{userSqno:7}};mockConsume.mockRejectedValueOnce(new Error('사용 한도')).mockImplementationOnce((_r:any,signal:AbortSignal)=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve(undefined))));render(<LanguageChatScreen screenId="AI_JAPANESE_CHAT_PAGE" refId={null}/>);fireEvent.change(screen.getByRole('textbox'),{target:{value:'こんにちは'}});fireEvent.click(screen.getByRole('button',{name:'전송'}));await screen.findByRole('alert');expect(JSON.parse((fetch as jest.Mock).mock.calls[0][1].body).language).toBe('ja');fireEvent.click(screen.getByRole('button',{name:'다시 시도'}));const signal=(fetch as jest.Mock).mock.calls[1][1].signal;fireEvent.click(screen.getByRole('button',{name:'응답 중단'}));expect(signal.aborted).toBe(true);await waitFor(()=>expect(screen.queryByRole('button',{name:'응답 중단'})).toBeNull())});

// 벤치마킹 G7: 추천 질문 칩은 바로 전송, 대화 종료는 확인 단계, 전송은 글자 있을 때만
test('suggestion chips send immediately and ending a chat asks first',async()=>{mockAuth={isLoading:false,isLoggedIn:true,user:{userSqno:7}};mockConsume.mockResolvedValue(undefined);render(<LanguageChatScreen screenId="AI_ENGLISH_CHAT_PAGE" refId={null}/>);expect(screen.getByRole('button',{name:'전송'})).toBeDisabled();fireEvent.click(screen.getByRole('button',{name:'How can I order an iced americano?'}));await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));expect(screen.getByRole('log')).toHaveTextContent('How can I order an iced americano?');fireEvent.click(await screen.findByRole('button',{name:'대화 종료'}));expect(fetch).toHaveBeenCalledTimes(1);expect(screen.getByRole('log')).toHaveTextContent('How can I order an iced americano?');fireEvent.click(screen.getByRole('button',{name:'종료'}));await waitFor(()=>expect(screen.queryByRole('button',{name:'대화 종료'})).toBeNull());expect(screen.getByRole('log').querySelector('[data-role="user"]')).toBeNull()});

describe('voice for English and Japanese chat', () => {
    class MockRecognition {
        static latest: MockRecognition;
        lang = '';
        onresult: ((event: {resultIndex: number; results: {isFinal: boolean; 0: {transcript: string}}[]}) => void) | null = null;
        onerror: ((event: {error: string}) => void) | null = null;
        onend: (() => void) | null = null;
        start = jest.fn();
        stop = jest.fn();
        abort = jest.fn();
        constructor() { MockRecognition.latest = this; }
    }

    class MockUtterance {
        lang = '';
        onend: (() => void) | null = null;
        constructor(public text: string) {}
    }

    const speak = jest.fn();
    const cancel = jest.fn();
    const restore: (() => void)[] = [];

    function setBrowserProperty(key: string, value: unknown) {
        const descriptor = Object.getOwnPropertyDescriptor(window, key);
        Object.defineProperty(window, key, {configurable: true, value});
        restore.push(() => {
            if (descriptor) Object.defineProperty(window, key, descriptor);
            else Reflect.deleteProperty(window, key);
        });
    }

    beforeEach(() => {
        mockAuth = {isLoading: false, isLoggedIn: true, user: {userSqno: 7}};
        speak.mockClear();
        cancel.mockClear();
        setBrowserProperty('isSecureContext', true);
        setBrowserProperty('webkitSpeechRecognition', MockRecognition);
        setBrowserProperty('speechSynthesis', {speak, cancel});
        setBrowserProperty('SpeechSynthesisUtterance', MockUtterance);
    });

    afterEach(() => {
        for (const restoreProperty of restore.splice(0).reverse()) restoreProperty();
    });

    test.each([
        {screenId: 'AI_ENGLISH_CHAT_PAGE', locale: 'en-US', transcript: 'Hello'},
        {screenId: 'AI_JAPANESE_CHAT_PAGE', locale: 'ja-JP', transcript: 'こんにちは'},
    ])('puts $locale speech into the editable draft without sending', async ({screenId, locale, transcript}) => {
        render(<LanguageChatScreen screenId={screenId} refId={null}/>);
        const input = screen.getByRole('textbox');
        fireEvent.change(input, {target: {value: '초안'}});
        fireEvent.click(screen.getByRole('button', {name: '음성 입력'}));
        const session = MockRecognition.latest;
        expect(session.lang).toBe(locale);
        expect(session.start).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', {name: '전송'})).toBeDisabled();
        fireEvent.click(screen.getByRole('button', {name: '음성 종료'}));
        expect(session.stop).toHaveBeenCalledTimes(1);
        act(() => {
            session.onresult?.({resultIndex: 0, results: [{isFinal: true, 0: {transcript}}]});
            session.onend?.();
        });
        expect(input).toHaveValue('초안 ' + transcript);
        expect(fetch).not.toHaveBeenCalled();
        mockConsume.mockResolvedValue(undefined);
        fireEvent.change(input, {target: {value: transcript + '!'}});
        fireEvent.click(screen.getByRole('button', {name: '전송'}));
        await waitFor(() => expect(screen.queryByRole('button', {name: '응답 중단'})).toBeNull());
        expect(JSON.parse((fetch as jest.Mock).mock.calls[0][1].body).message).toBe(transcript + '!');
    });

    test('keeps the draft after permission denial and aborts recognition when changing languages', () => {
        const {rerender} = render(<LanguageChatScreen screenId="AI_ENGLISH_CHAT_PAGE" refId={null}/>);
        const input = screen.getByRole('textbox');
        fireEvent.change(input, {target: {value: 'My draft'}});
        fireEvent.click(screen.getByRole('button', {name: '음성 입력'}));
        act(() => MockRecognition.latest.onerror?.({error: 'not-allowed'}));
        expect(screen.getByRole('alert')).toHaveTextContent('마이크 권한');
        expect(input).toHaveValue('My draft');
        fireEvent.click(screen.getByRole('button', {name: '음성 입력'}));
        const session = MockRecognition.latest;
        rerender(<LanguageChatScreen screenId="AI_JAPANESE_CHAT_PAGE" refId={null}/>);
        expect(session.abort).toHaveBeenCalledTimes(1);
        expect(session.onresult).toBeNull();
        expect(input).toHaveValue('');
    });

    test('reads the Japanese reply and Korean explanation with separate language settings', async () => {
        mockConsume.mockImplementation(async (_response, _signal, onChunk) => {
            onChunk('こんにちは。안녕하세요라는 뜻이에요.');
        });
        render(<LanguageChatScreen screenId="AI_JAPANESE_CHAT_PAGE" refId={null}/>);
        fireEvent.click(screen.getByRole('button', {name: '東京でおすすめの場所は？'}));
        const read = await screen.findByRole('button', {name: '답변 읽기'});
        expect(speak).not.toHaveBeenCalled();
        fireEvent.click(read);
        expect(speak.mock.calls.map(([utterance]) => [utterance.text, utterance.lang])).toEqual([
            ['こんにちは。', 'ja-JP'],
            ['안녕하세요라는 뜻이에요.', 'ko-KR'],
        ]);
        fireEvent.click(screen.getByRole('button', {name: '읽기 중지'}));
        expect(cancel).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', {name: '답변 읽기'})).toBeInTheDocument();
    });
});
