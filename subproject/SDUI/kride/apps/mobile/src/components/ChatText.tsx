import { Text } from 'react-native';

/** The AI marks bold words and headings with ** and #. Shown as they are, they read as stray signs. */
export const chatParts = (answer: string): Array<{ text: string; bold: boolean }> =>
  answer
    .replace(/^#{1,6}[ \t]+(.*)$/gm, (_line, title: string) => `**${title.replace(/\*\*/g, '')}**`)
    .replace(/^([ \t]*)[*-][ \t]+/gm, '$1• ')
    .split(/(\*\*[^*\n]+\*\*)/)
    .map((piece) => ({ text: piece.replace(/\*\*/g, ''), bold: /^\*\*[^*\n]+\*\*$/.test(piece) }))
    .filter((piece) => piece.text);

/** An answer with its bold words in bold. While it is still being written, a half-arrived ** is simply left out. */
export default function ChatText({ answer }: { answer: string }) {
  return (
    <Text selectable className="text-base leading-6 text-gray-900">
      {chatParts(answer).map((part, index) => (part.bold ? <Text key={index} className="font-bold">{part.text}</Text> : part.text))}
    </Text>
  );
}
