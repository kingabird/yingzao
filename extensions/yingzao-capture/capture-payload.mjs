export function buildSelectionCapture(selectionText, pageUrl, tabUrl) {
  return {
    kind: "text",
    rawText: typeof selectionText === "string" ? selectionText.trim() : "",
    sourceUrl: (typeof pageUrl === "string" && pageUrl) || (typeof tabUrl === "string" && tabUrl) || "",
  };
}

export function selectionTextWithLineBreaks() {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return "";
  const fragment = selection.getRangeAt(0).cloneContents();
  const chunks = [];
  const blockTags = new Set(["ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DIV", "DL", "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "LI", "MAIN", "NAV", "OL", "P", "PRE", "SECTION", "TABLE", "TD", "TH", "TR", "UL"]);
  const appendBreak = () => {
    const last = chunks.at(-1) || "";
    if (chunks.length && !last.endsWith("\n")) chunks.push("\n");
  };
  const visit = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      chunks.push(node.textContent || "");
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node;
    if (element.tagName === "BR") {
      appendBreak();
      return;
    }
    const isBlock = blockTags.has(element.tagName);
    if (isBlock) appendBreak();
    for (const child of element.childNodes) visit(child);
    if (isBlock) appendBreak();
  };
  for (const child of fragment.childNodes) visit(child);
  return chunks.join("").replace(/\r\n?/g, "\n");
}
