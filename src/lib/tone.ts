/** Pastel tile colours. Full class names so Tailwind can see them. */
export const TONES = {
  blush: "bg-blush text-blush-ink",
  peach: "bg-peach text-peach-ink",
  butter: "bg-butter text-butter-ink",
  sage: "bg-sage text-sage-ink",
  sky: "bg-sky text-sky-ink",
  lilac: "bg-lilac text-lilac-ink",
} as const;

export type Tone = keyof typeof TONES;

const NAMES = Object.keys(TONES) as Tone[];

/** The same name always gets the same colour. */
export function toneFor(name: string): Tone {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return NAMES[h % NAMES.length];
}
