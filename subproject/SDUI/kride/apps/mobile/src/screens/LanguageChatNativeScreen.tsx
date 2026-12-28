import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChatFailure, MESSAGE_LIMIT, askLanguageChat, buildChatMessage, type ChatLanguage, type ChatTurn } from '../languageChat';

type LanguageText = { name: string; about: string; placeholder: string; suggestions: string[] };

/** Same suggested questions as the web's chat. */
const LANGUAGES: Record<ChatLanguage, LanguageText> = {
  en: {
    name: '영어',
    about: 'AI가 영어로 답하고 짧은 한국어 설명을 붙여 줘요.',
    placeholder: '영어나 한국어로 입력',
    suggestions: ['How can I order an iced americano?', 'Where is the nearest subway station?', 'Can I line up here for the merch booth?'],
  },
  ja: {
    name: '일본어',
    about: 'AI가 일본어로 답하고 짧은 한국어 설명을 붙여 줘요.',
    placeholder: '日本語か韓国語で入力',
    suggestions: ['東京でおすすめの場所は？', 'コンサート会場までどう行けばいいですか？', 'このグッズはいくらですか？'],
  },
  ko: {
    name: '한국어',
    about: 'AI가 한국어로 답하고 이어서 질문해 줘요.',
    placeholder: '한국어로 입력',
    suggestions: ['근처 지하철역이 어디예요?', '이 굿즈 얼마예요?', '콘서트장까지 어떻게 가요?'],
  },
};
const ORDER: ChatLanguage[] = ['en', 'ja', 'ko'];

/** Within this many points of the end, the thread keeps following the answer. */
const NEAR_END = 80;

const SmallButton = ({ label, danger, onPress }: { label: string; danger?: boolean; onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    className={`min-h-11 justify-center rounded-full border px-4 ${danger ? 'border-[#8b0610] bg-[#fff0f1]' : 'border-gray-300 bg-white'}`}
    onPress={onPress}
  >
    <Text className={`font-bold ${danger ? 'text-[#8b0610]' : 'text-gray-800'}`}>{label}</Text>
  </Pressable>
);

const Turn = ({ turn, onRetry }: { turn: ChatTurn; onRetry?: () => void }) => {
  const note =
    turn.status === 'failed' ? turn.error : turn.status === 'stopped' ? '답변을 멈췄어요.' : turn.answer ? '' : '답변을 쓰는 중…';
  const failed = turn.status === 'failed';
  return (
    <View className="gap-3">
      <View className="max-w-[88%] self-end rounded-2xl rounded-br-sm bg-kride px-4 py-3">
        <Text selectable className="text-base leading-6 text-white">{turn.question}</Text>
      </View>
      <View
        className={`max-w-[92%] gap-2 self-start rounded-2xl rounded-bl-sm border px-4 py-3 ${failed ? 'border-[#f5c2c5] bg-[#fff0f1]' : 'border-gray-200 bg-white'}`}
      >
        {turn.answer ? <Text selectable className="text-base leading-6 text-gray-900">{turn.answer}</Text> : null}
        {note ? (
          <Text accessibilityLiveRegion="polite" className={`text-sm leading-5 ${failed ? 'text-[#8b0610]' : 'text-gray-600'}`}>{note}</Text>
        ) : null}
        {onRetry ? <View className="self-start"><SmallButton label="다시 시도" onPress={onRetry} /></View> : null}
      </View>
    </View>
  );
};

/** One language's conversation. It lives in memory only, like the web's. */
const Conversation = ({ apiBase, language, visible }: { apiBase: string; language: ChatLanguage; visible: boolean }) => {
  const { name, about, placeholder, suggestions } = LANGUAGES[language];
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const active = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const thread = useRef<ScrollViewInstance>(null);
  const followEnd = useRef(true);
  const last = turns[turns.length - 1];
  const busy = last?.status === 'writing';

  useEffect(() => () => active.current?.abort(), []);

  const ask = async (question: string, earlier: ChatTurn[]) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const id = nextId.current++;
    const update = (change: (turn: ChatTurn) => Partial<ChatTurn>) =>
      setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, ...change(turn) } : turn)));
    followEnd.current = true;
    setConfirmEnd(false);
    setTurns([...earlier, { id, question, answer: '', status: 'writing' }]);
    try {
      await askLanguageChat({
        apiBase,
        language,
        message: buildChatMessage(earlier, question),
        signal: controller.signal,
        onText: (text) => update((turn) => ({ answer: turn.answer + text })),
      });
      if (!controller.signal.aborted) update(() => ({ status: 'done' }));
    } catch (error) {
      if (controller.signal.aborted) return; // stop() already said so.
      const failure = error instanceof ChatFailure ? error : new ChatFailure('답변을 받지 못했어요. 다시 시도해 주세요.');
      update(() => ({ status: 'failed', error: failure.message, canRetry: failure.canRetry }));
    } finally {
      if (active.current === controller) active.current = null;
    }
  };

  const stop = () => {
    active.current?.abort();
    active.current = null;
    setTurns((current) => current.map((turn) => (turn.status === 'writing' ? { ...turn, status: 'stopped' } : turn)));
  };

  const send = () => {
    const question = draft.trim();
    if (!question || busy) return;
    setDraft('');
    void ask(question, turns);
  };

  const end = () => {
    stop();
    setTurns([]);
    setConfirmEnd(false);
  };

  const canSend = Boolean(draft.trim()) && !busy;
  return (
    <View className="flex-1" style={visible ? undefined : { display: 'none' }}>
      <ScrollView
        ref={thread}
        className="flex-1"
        contentContainerClassName="gap-4 px-5 pb-4 pt-2"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={100}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          followEnd.current = contentSize.height - layoutMeasurement.height - contentOffset.y < NEAR_END;
        }}
        onContentSizeChange={() => {
          if (turns.length && followEnd.current) thread.current?.scrollToEnd({ animated: false });
        }}
      >
        {turns.length === 0 ? (
          <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-5">
            <Text className="text-base font-bold leading-6 text-gray-900">{about}</Text>
            <Text className="text-sm leading-5 text-gray-600">무엇이든 물어보세요. 아래 질문을 누르면 바로 시작해요.</Text>
            {suggestions.map((question) => (
              <Pressable
                key={question}
                accessibilityRole="button"
                className="min-h-12 justify-center rounded-xl border border-[#f5c2c5] bg-[#fff0f1] px-4 py-2"
                onPress={() => void ask(question, turns)}
              >
                <Text className="text-base leading-6 text-[#8b0610]">{question}</Text>
              </Pressable>
            ))}
            <Text className="text-xs leading-5 text-gray-600">대화는 저장되지 않아요. 이 화면을 나가면 사라져요.</Text>
          </View>
        ) : null}
        {turns.map((turn) => (
          <Turn
            key={turn.id}
            turn={turn}
            onRetry={
              turn === last && (turn.status === 'stopped' || (turn.status === 'failed' && turn.canRetry))
                ? () => void ask(turn.question, turns.slice(0, -1))
                : undefined
            }
          />
        ))}
        {turns.length > 0 && !busy ? (
          confirmEnd ? (
            <View className="gap-2 self-center">
              <Text className="text-center text-sm text-gray-700">대화 내용이 사라져요. 종료할까요?</Text>
              <View className="flex-row justify-center gap-2">
                <SmallButton label="계속하기" onPress={() => setConfirmEnd(false)} />
                <SmallButton label="종료" danger onPress={end} />
              </View>
            </View>
          ) : (
            <View className="self-center"><SmallButton label="대화 종료" onPress={() => setConfirmEnd(true)} /></View>
          )
        ) : null}
      </ScrollView>

      <View className="flex-row items-end gap-2 border-t border-gray-200 bg-white px-4 py-2">
        <TextInput
          accessibilityLabel={`${name} 메시지`}
          className="max-h-32 min-h-12 flex-1 rounded-2xl border border-gray-300 bg-white px-4 py-3 text-base text-gray-950"
          multiline
          maxLength={MESSAGE_LIMIT}
          value={draft}
          onChangeText={setDraft}
          placeholder={placeholder}
          placeholderTextColor="#6b7280"
        />
        {busy ? (
          <Pressable
            accessibilityRole="button"
            className="min-h-12 justify-center rounded-full border border-gray-300 bg-white px-5"
            onPress={stop}
          >
            <Text className="font-bold text-gray-800">멈추기</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSend }}
            disabled={!canSend}
            className={`min-h-12 justify-center rounded-full px-5 ${canSend ? 'bg-kride' : 'bg-gray-200'}`}
            onPress={send}
          >
            <Text className={`font-bold ${canSend ? 'text-white' : 'text-gray-600'}`}>전송</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
};

type Props = { apiBase: string; initialLanguage: ChatLanguage };

/**
 * AI_ENGLISH / JAPANESE / KOREAN_CHAT_PAGE in one screen, text only. Each
 * language keeps its own conversation while the screen is open, so looking at
 * another language does not throw a conversation away.
 */
export default function LanguageChatNativeScreen({ apiBase, initialLanguage }: Props) {
  const [language, setLanguage] = useState(initialLanguage);
  const [opened, setOpened] = useState<ChatLanguage[]>([initialLanguage]);
  const open = (next: ChatLanguage) => {
    setLanguage(next);
    setOpened((current) => (current.includes(next) ? current : [...current, next]));
  };
  return (
    <SafeAreaView testID="language-chat" edges={['top']} style={{ flex: 1, backgroundColor: '#fdfbf7' }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View className="gap-3 px-5 pb-3 pt-3">
          <Text accessibilityRole="header" className="text-2xl font-bold text-gray-900">AI 언어 채팅</Text>
          <View accessibilityRole="tablist" className="flex-row gap-2">
            {ORDER.map((key) => (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected: key === language }}
                className={`min-h-11 flex-1 items-center justify-center rounded-full border ${key === language ? 'border-kride bg-[#fff0f1]' : 'border-gray-300 bg-white'}`}
                onPress={() => open(key)}
              >
                <Text className={key === language ? 'font-bold text-[#8b0610]' : 'text-gray-700'}>{LANGUAGES[key].name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        {opened.map((key) => (
          <Conversation key={key} apiBase={apiBase} language={key} visible={key === language} />
        ))}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
