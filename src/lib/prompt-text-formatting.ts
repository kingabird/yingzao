export function topAlignPromptText(value: string) {
  return value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trimStart())
    .join("\n")
    .trim();
}

export function promptTextContent(value: string) {
  return topAlignPromptText(value).replace(/\s+/g, " ").trim();
}
