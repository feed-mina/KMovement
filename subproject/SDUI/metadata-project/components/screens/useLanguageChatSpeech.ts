'use client';

import {useEffect, useRef, useState, useSyncExternalStore} from 'react';

type RecognitionResult = {isFinal: boolean; 0: {transcript: string}};
type Recognition = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: ((event: {resultIndex: number; results: ArrayLike<RecognitionResult>}) => void) | null;
    onerror: ((event: {error: string}) => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
};
type SpeechWindow = Window & {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
};

function recognitionConstructor() {
    const browser = window as SpeechWindow;
    return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

const INPUT = 1;
const OUTPUT = 2;
const subscribe = () => () => {};
const getServerCapabilities = () => 0;
function getCapabilities() {
    const canRecognize = window.isSecureContext && !!recognitionConstructor();
    const canSpeak = !!window.speechSynthesis && typeof SpeechSynthesisUtterance === 'function';
    return (canRecognize ? INPUT : 0) | (canSpeak ? OUTPUT : 0);
}

const RECOGNITION_ERRORS: Record<string, string> = {
    'not-allowed': '브라우저에서 이 사이트의 마이크 권한을 허용한 뒤 다시 눌러 주세요.',
    'service-not-allowed': '브라우저에서 음성 인식을 사용할 수 없어요. 키보드로 입력해 주세요.',
    'audio-capture': '사용할 수 있는 마이크를 찾지 못했어요. 마이크 연결을 확인해 주세요.',
    'no-speech': '말소리를 듣지 못했어요. 음성 입력을 눌러 다시 말해 주세요.',
    network: '음성 인식 연결이 끊겼어요. 연결을 확인하거나 키보드로 입력해 주세요.',
    'language-not-supported': '브라우저가 이 언어의 음성 입력을 지원하지 않아요. 키보드로 입력해 주세요.',
};

function speechSegments(content: string, locale: string) {
    const sections = content.replace(/([。！？])\s*/g, '$1\n').replace(/([.!?])\s+/g, '$1\n').split('\n');
    const segments: {text: string; lang: string}[] = [];
    for (const section of sections) {
        const text = section.trim();
        if (!text) continue;
        const lang = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/.test(text) ? 'ko-KR' : locale;
        const previous = segments[segments.length - 1];
        if (previous?.lang === lang) previous.text += ' ' + text;
        else segments.push({text, lang});
    }
    return segments;
}

function cancelRecognition(ref: {current: Recognition | null}) {
    const recognition = ref.current;
    if (!recognition) return;
    ref.current = null;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    recognition.abort();
}

function cancelPlayback(ref: {current: SpeechSynthesisUtterance[] | null}) {
    if (!ref.current) return;
    ref.current = null;
    window.speechSynthesis.cancel();
}

export function useLanguageChatSpeech(language: 'en' | 'ja' | 'ko', accountId: string | number | null | undefined) {
    const capabilities = useSyncExternalStore(subscribe, getCapabilities, getServerCapabilities);
    const locale = language === 'en' ? 'en-US' : 'ja-JP';
    const recognition = useRef<Recognition | null>(null);
    const playback = useRef<SpeechSynthesisUtterance[] | null>(null);
    const [phase, setPhase] = useState<'idle' | 'listening' | 'finishing'>('idle');
    const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        setPhase('idle');
        setSpeakingIndex(null);
        setError('');
        return () => {
            cancelRecognition(recognition);
            cancelPlayback(playback);
        };
    }, [language, accountId]);

    function resetSpeech() {
        cancelRecognition(recognition);
        cancelPlayback(playback);
        setPhase('idle');
        setSpeakingIndex(null);
        setError('');
    }

    function startRecognition(onTranscript: (text: string) => void) {
        if (recognition.current) return;
        const Constructor = recognitionConstructor();
        if (!Constructor) return;
        cancelPlayback(playback);
        setSpeakingIndex(null);
        setError('');
        let heard = false;
        try {
            const session = new Constructor();
            recognition.current = session;
            session.lang = locale;
            session.continuous = false;
            session.interimResults = false;
            session.onresult = event => {
                if (recognition.current !== session) return;
                const parts: string[] = [];
                for (let index = event.resultIndex; index < event.results.length; index++) {
                    const result = event.results[index];
                    if (result.isFinal && result[0].transcript.trim()) parts.push(result[0].transcript.trim());
                }
                if (parts.length) {
                    heard = true;
                    onTranscript(parts.join(' '));
                }
            };
            session.onerror = event => {
                if (recognition.current !== session) return;
                recognition.current = null;
                setPhase('idle');
                setError(RECOGNITION_ERRORS[event.error] ?? '음성 입력에 문제가 생겼어요. 다시 시도하거나 키보드로 입력해 주세요.');
            };
            session.onend = () => {
                if (recognition.current !== session) return;
                recognition.current = null;
                setPhase('idle');
                if (!heard) setError(RECOGNITION_ERRORS['no-speech']);
            };
            setPhase('listening');
            session.start();
        } catch {
            recognition.current = null;
            setPhase('idle');
            setError('마이크를 시작하지 못했어요. 마이크 권한을 확인해 주세요.');
        }
    }

    function stopRecognition() {
        const session = recognition.current;
        if (!session) return;
        setPhase('finishing');
        session.stop();
    }

    function readReply(index: number, content: string) {
        if (recognition.current) return;
        cancelPlayback(playback);
        setSpeakingIndex(null);
        setError('');
        if (speakingIndex === index) return;
        const queue = speechSegments(content, locale).map(({text, lang}) => {
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = lang;
            return utterance;
        });
        if (!queue.length) return;
        playback.current = queue;
        setSpeakingIndex(index);
        queue.forEach((utterance, position) => {
            utterance.onend = () => {
                if (playback.current === queue && position === queue.length - 1) {
                    playback.current = null;
                    setSpeakingIndex(null);
                }
            };
            utterance.onerror = () => {
                if (playback.current !== queue) return;
                cancelPlayback(playback);
                setSpeakingIndex(null);
                setError('답변을 읽지 못했어요. 기기의 음성 설정을 확인해 주세요.');
            };
            if (playback.current === queue) window.speechSynthesis.speak(utterance);
        });
    }

    return {
        canRecognize: language !== 'ko' && !!(capabilities & INPUT),
        canSpeak: language !== 'ko' && !!(capabilities & OUTPUT),
        phase, speakingIndex, error, startRecognition, stopRecognition, readReply, resetSpeech,
    };
}
