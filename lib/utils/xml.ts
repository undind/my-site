function isXmlForbiddenCharacter(character: string): boolean {
  const codePoint = character.codePointAt(0)!;
  return (
    codePoint <= 0x08 ||
    codePoint === 0x0b ||
    codePoint === 0x0c ||
    (codePoint >= 0x0e && codePoint <= 0x1f) ||
    (character.length === 1 && codePoint >= 0xd800 && codePoint <= 0xdfff) ||
    codePoint === 0xfffe ||
    codePoint === 0xffff
  );
}

export function hasXmlForbiddenCharacters(value: string): boolean {
  return Array.from(value).some(isXmlForbiddenCharacter);
}

export function sanitizeXmlText(value: string): string {
  return Array.from(value, (character) => (isXmlForbiddenCharacter(character) ? "" : character)).join("");
}
