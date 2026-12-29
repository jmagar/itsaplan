// Characters that draw nothing or turn the order of the text around them. The two joiners are
// left out, which Persian and emoji are written with.
const UNSEEN = /(?![\n\t\u200C\u200D])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

// The text with such characters written out, so that it shows all that a person decides on.
export const visibleText = (text: string): string =>
  text
    .replaceAll('\r\n', '\n')
    .replace(
      UNSEEN,
      (char) => `‹U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}›`,
    );
