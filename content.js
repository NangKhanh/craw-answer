(() => {
  if (globalThis.__quizCrawlerInstalled) return;
  globalThis.__quizCrawlerInstalled = true;

  let stopped = true;
  let runId = 0;
  let currentItems = [];
  let activeTabId = null;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const normalize = (value) => (value || "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("vi");

  function visible(element) {
    if (!element) return false;
    const style = getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && element.getClientRects().length > 0;
  }

  async function saveState(status, items, running) {
    const state = { status, items, running, tabId: activeTabId, updatedAt: Date.now() };
    await chrome.storage.local.set({ quizCrawlerState: state });
    chrome.runtime.sendMessage({ type: "QUIZ_CRAWLER_STATE", state }).catch(() => {});
  }

  function findQuestionImage(element) {
    let container = element;
    let nearestImageUrl = null;
    for (let depth = 0; container && depth <= 6; depth++, container = container.parentElement) {
      const images = [
        ...(container.matches?.("img") ? [container] : []),
        ...container.querySelectorAll("img")
      ].filter(visible);
      for (const image of images) {
        const url = image.currentSrc || image.getAttribute("data-src") || image.src;
        if (!url) continue;
        nearestImageUrl ||= url;
        const bounds = image.getBoundingClientRect();
        if (Math.max(image.naturalWidth, bounds.width) >= 80 && Math.max(image.naturalHeight, bounds.height) >= 60) {
          return url;
        }
      }
    }
    return nearestImageUrl;
  }

  function questionKey(question) {
    if (!question) return "";
    return `${normalize(question.text)}\u0000${question.imageUrl || ""}`;
  }

  function findQuestion() {
    const selector = [
      "[class*=question]", "[id*=question]", "h1", "h2", "h3", "p"
    ].join(",");
    const candidates = [...document.querySelectorAll(selector)]
      .filter(visible)
      .map((element) => {
        const text = (element.innerText || element.textContent || "").trim();
        const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
        const className = typeof element.className === "string" ? element.className : "";
        const questionClass = /question/i.test(`${className} ${element.id || ""}`);
        return { text, lines, questionClass, tag: element.tagName, element };
      })
      .filter(({ text, lines }) => text.length >= 20 && text.length <= 1200 && lines.length <= 3)
      .filter(({ text }) => !/câu trả lời chính xác là|phản hồi:/i.test(text))
      .filter(({ text }) => !/^\s*\d+\s*[-.)]/.test(text));

    candidates.sort((a, b) => {
      const score = (item) => (item.questionClass ? 10000 : 0) +
        (item.tag === "P" || /^H[1-3]$/.test(item.tag) ? 2000 : 0) - item.text.length;
      return score(b) - score(a);
    });
    const candidate = candidates[0];
    return candidate ? {
      text: candidate.text,
      imageUrl: findQuestionImage(candidate.element)
    } : null;
  }

  function findAnswerOptions() {
    const options = [];
    const seen = new Set();
    for (const label of [...document.querySelectorAll("label")].filter(visible)) {
      const input = label.querySelector('input[type="radio"]') ||
        (label.htmlFor && document.getElementById(label.htmlFor));
      if (input && !seen.has(input)) {
        seen.add(input);
        options.push({ element: label, input });
      }
    }
    if (options.length) return options;

    for (const radio of [...document.querySelectorAll('input[type="radio"], [role="radio"]')]) {
      const label = radio.closest("label") ||
        (radio.id && document.querySelector(`label[for="${CSS.escape(radio.id)}"]`));
      const option = label && visible(label) ? { element: label, input: radio } : (visible(radio) ? { element: radio, input: radio } : null);
      if (option && !seen.has(radio)) {
        seen.add(radio);
        options.push(option);
      }
    }
    return options;
  }

  function findButton(names) {
    const elements = [...document.querySelectorAll("button, input[type=button], input[type=submit], [role=button], a")]
      .filter(visible);
    return elements.find((element) => {
      const text = normalize(element.innerText || element.textContent || element.value || element.getAttribute("aria-label"));
      return names.some((name) => text === normalize(name) || text.includes(normalize(name)));
    });
  }

  function readCorrectAnswer() {
    const marker = "câu trả lời chính xác là:";
    const nodes = [...document.querySelectorAll("body *")].filter(visible);
    const candidates = nodes
      .map((element) => ({ element, text: (element.innerText || element.textContent || "").trim() }))
      .filter(({ text }) => normalize(text).includes(marker))
      .sort((a, b) => a.text.length - b.text.length);

    for (const candidate of candidates) {
      let text = candidate.text;
      if (!normalize(text).includes(marker) || text.length < marker.length + 2) {
        text = candidate.element.parentElement?.innerText || "";
      }
      const escapedMarker = /câu trả lời chính xác là\s*:\s*/i;
      const answerBlock = text.split(escapedMarker)[1];
      if (!answerBlock) continue;
      const answer = answerBlock.split(/\n\s*phản hồi\s*:/i)[0]
        .split(/\n\s*phản hồi\s*$/i)[0]
        .replace(/\s+/g, " ")
        .replace(/^\s*\d+\s*[-–.)]\s*/, "")
        .trim();
      if (answer) return answer;
    }

    const body = document.body?.innerText || "";
    const match = body.match(/Câu trả lời chính xác là\s*:\s*([\s\S]*?)(?=\n\s*Phản hồi\s*:|$)/i);
    return match?.[1]?.replace(/\s+/g, " ").replace(/^\s*\d+\s*[-–.)]\s*/, "").trim() || "";
  }

  async function waitForAnswer(previousAnswer, id) {
    const deadline = Date.now() + 5000;
    while (!stopped && id === runId && Date.now() < deadline) {
      const answer = readCorrectAnswer();
      if (answer && answer !== previousAnswer) return answer;
      if (answer && previousAnswer === "") return answer;
      await wait(200);
    }
    return "";
  }

  async function run(tabId) {
    stopped = false;
    const id = ++runId;
    activeTabId = tabId;
    currentItems = [];
    const items = currentItems;
    const seen = new Set();
    await saveState("Đang crawl câu hỏi đầu tiên…", items, true);

    while (!stopped && id === runId) {
      const question = findQuestion();
      if (!question) {
        await saveState("Không nhận diện được câu hỏi trên trang. Đã dừng.", items, false);
        stopped = true;
        return;
      }

      const questionKeyValue = questionKey(question);
      if (!seen.has(questionKeyValue)) {
        const options = findAnswerOptions();
        if (!options.length) {
          await saveState(`Không tìm thấy lựa chọn cho câu ${items.length + 1}. Đã dừng.`, items, false);
          stopped = true;
          return;
        }

        const previousAnswer = readCorrectAnswer();
        const first = options[0];
        if (first.input && "checked" in first.input) first.input.click();
        else first.element.click();

        const answer = await waitForAnswer(previousAnswer, id);
        if (stopped || id !== runId) return;
        if (!answer) {
          await saveState(`Không tìm thấy “Câu trả lời chính xác là:” cho câu ${items.length + 1}. Đã dừng.`, items, false);
          stopped = true;
          return;
        }
        items.push({ question: question.text, answer, imageUrl: question.imageUrl });
        seen.add(questionKeyValue);
        await saveState(`Đã lưu ${items.length} câu.`, items, true);
      } else {
        await wait(300);
      }

      if (stopped || id !== runId) return;
      let nextButton = findButton(["Tiếp", "Câu tiếp", "Tiếp theo"]);
      if (!nextButton) {
        await wait(500);
        nextButton = findButton(["Tiếp", "Câu tiếp", "Tiếp theo"]);
      }
      if (!nextButton) {
        await saveState(`Hoàn tất crawl: đã lưu ${items.length} câu.`, items, false);
        stopped = true;
        return;
      }

      nextButton.click();
      const oldQuestion = questionKeyValue;
      const deadline = Date.now() + 7000;
      while (!stopped && id === runId && Date.now() < deadline && questionKey(findQuestion()) === oldQuestion) {
        await wait(200);
      }
      if (questionKey(findQuestion()) === oldQuestion) {
        await saveState("Đã bấm Tiếp nhưng câu hỏi không thay đổi. Đã dừng.", items, false);
        stopped = true;
        return;
      }
      await wait(250);
    }
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "QUIZ_CRAWLER_START") run(message.tabId);
    if (message?.type === "QUIZ_CRAWLER_STOP") {
      stopped = true;
      runId++;
      saveState(`Đã dừng crawl. Đã giữ lại ${currentItems.length} câu đã lưu.`, currentItems, false);
    }
  });
})();
