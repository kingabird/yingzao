((scope) => {
  function replaceContent(element, value) {
    const paragraphs = String(value ?? "")
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((line) => {
        const paragraph = document.createElement("p");
        if (line) paragraph.textContent = line;
        else paragraph.append(document.createElement("br"));
        return paragraph;
      });
    element.replaceChildren(...paragraphs);
  }

  scope.YingzaoXiaohongshuEditorFormat = Object.freeze({ replaceContent });
})(globalThis);
