const startButton = document.querySelector("#start");
const stopButton = document.querySelector("#stop");
const statusNode = document.querySelector("#status");
const resultSection = document.querySelector("#result-section");
const resultNode = document.querySelector("#result");
const countNode = document.querySelector("#count");
const copyButton = document.querySelector("#copy");
const clearButton = document.querySelector("#clear");
let currentState = {};

function toSource(data = []) {
  const rows = data.map(({ question, answer, imageUrl }) =>
    `  {\n    question: ${JSON.stringify(question)},\n    answer: ${JSON.stringify(answer)},\n    imageUrl: ${JSON.stringify(imageUrl ?? null)}\n  }`
  );
  return rows.length ? `[\n${rows.join(",\n")}\n]` : "[]";
}

function render(state = {}) {
  currentState = state;
  statusNode.textContent = state.status || "Mở trang câu hỏi rồi bấm Start crawl.";
  startButton.disabled = Boolean(state.running);
  stopButton.disabled = !state.running;
  resultSection.hidden = !state.items?.length;
  countNode.textContent = String(state.items?.length || 0);
  resultNode.value = toSource(state.items || []);
  clearButton.disabled = Boolean(state.running) || !state.items?.length;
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
    const initialState = { running: true, status: "Đang bắt đầu crawl…", items: [], tabId: tab.id };
    await chrome.storage.local.set({ quizCrawlerState: initialState });
    await chrome.tabs.sendMessage(tab.id, { type: "QUIZ_CRAWLER_START", tabId: tab.id });
    render({ ...initialState, status: "Đã bắt đầu. Mở lại extension để xem tiến độ và kết quả." });
  } catch (error) {
    render({ status: `Không thể chạy trên trang này: ${error.message}`, items: [] });
  }
});

stopButton.addEventListener("click", async () => {
  stopButton.disabled = true;
  try {
    const stored = await chrome.storage.local.get("quizCrawlerState");
    const savedState = stored.quizCrawlerState || currentState;
    let tabId = savedState.tabId || currentState.tabId;
    if (!tabId) {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      tabId = tab?.id;
    }

    if (tabId) {
      try {
        await chrome.tabs.sendMessage(tabId, { type: "QUIZ_CRAWLER_STOP" });
        statusNode.textContent = "Đã gửi yêu cầu dừng…";
        return;
      } catch {
        // Trang đã tải lại hoặc content script đã bị ngắt; lưu trạng thái dừng bên popup.
      }
    }

    const items = savedState.items || [];
    const stoppedState = {
      ...savedState,
      running: false,
      status: `Đã dừng crawl. Đã giữ lại ${items.length} câu đã lưu.`,
      items,
      tabId: tabId || savedState.tabId || null,
      updatedAt: Date.now()
    };
    await chrome.storage.local.set({ quizCrawlerState: stoppedState });
    render(stoppedState);
  } catch (error) {
    stopButton.disabled = false;
    statusNode.textContent = `Không thể dừng crawl: ${error.message}`;
  }
});

copyButton.addEventListener("click", async () => {
  await navigator.clipboard.writeText(resultNode.value);
  copyButton.textContent = "Đã sao chép";
  setTimeout(() => { copyButton.textContent = "Sao chép"; }, 1400);
});

clearButton.addEventListener("click", async () => {
  clearButton.disabled = true;
  try {
    const stored = await chrome.storage.local.get("quizCrawlerState");
    const savedState = stored.quizCrawlerState || currentState;
    if (savedState.running) {
      render(savedState);
      statusNode.textContent = "Hãy dừng crawl trước khi xóa dữ liệu.";
      return;
    }
    const clearedState = {
      ...savedState,
      items: [],
      status: "Đã xóa dữ liệu đã lưu.",
      updatedAt: Date.now()
    };
    await chrome.storage.local.set({ quizCrawlerState: clearedState });
    render(clearedState);
  } catch (error) {
    clearButton.disabled = false;
    statusNode.textContent = `Không thể xóa dữ liệu: ${error.message}`;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.quizCrawlerState) render(changes.quizCrawlerState.newValue || {});
});

loadState();
