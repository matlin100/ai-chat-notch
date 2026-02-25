const EMOJIS = [
  '😀',
  '😄',
  '😁',
  '😆',
  '😅',
  '😂',
  '🙂',
  '🙃',
  '😉',
  '😊',
] as const;

let currentIndex = 0;

export function getNextEmoji() {
  const emoji = EMOJIS[currentIndex];
  currentIndex = (currentIndex + 1) % EMOJIS.length;
  return emoji;
}

