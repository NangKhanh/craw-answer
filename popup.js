const startButton = document.querySelector("#start");
const statusNode = document.querySelector("#status");
const resultSection = document.querySelector("#result-section");
const resultNode = document.querySelector("#result");
const countNode = document.querySelector("#count");
const copyButton = document.querySelector("#copy");

function toSource(data = []) {
  const rows = data.map(({ question, answer }) =>
    `  {\n    question: ${JSON.stringify(question)},\n    answer: ${JSON.stringify(answer)}\n  }`
  );
  return rows.length ? `[\n${rows.join(",\n")}\n]` : "[]";
}

function render(state = {}) {
  statusNode.textContent = state.status || "Mở trang câu hỏi rồi bấm Start crawl.";
  startButton.disabled = Boolean(state.running);
  resultSection.hidden = !state.items?.length;
  countNode.textContent = String(state.items?.length || 0);
  resultNode.value = toSource(state.items || []);
  startButton.textContent = state.running ? "Đang crawl…" : "Start crawl";
}

async function loadState() {
  const stored = await chrome.storage.local.get("quizCrawlerState");
  render(stored.quizCrawlerState || {});
}

startButton.addEventListener("click", async () => {
  startButton.disabled = true;
  statusNode.textContent = "Đang kết nối với tab hiện tại…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("Không tìm thấy tab hiện tại.");
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    await chrome.storage.local.set({ quizCrawlerState: { running: true, status: "Đang bắt đầu crawl…", items: [] } });
    await chrome.tabs.sendMessage(tab.id, { type: "QUIZ_CRAWLER_START" });
    render({ running: true, status: "Đã bắt đầu. Mở lại extension để xem tiến độ và kết quả.", items: [] });
  } catch (error) {
    render({ status: `Không thể chạy trên trang này: ${error.message}`, items: [] });
  }
});

copyButton.addEventListener("click", async () => {
  await navigator.clipboard.writeText(resultNode.value);
  copyButton.textContent = "Đã sao chép";
  setTimeout(() => { copyButton.textContent = "Sao chép"; }, 1400);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.quizCrawlerState) render(changes.quizCrawlerState.newValue || {});
});

loadState();
