const TopicPackagePreview = (() => {
  const storageKey = "mc-mall-admin-topic-packages-v1";
  const audiences = { all: "通用", male: "男款", female: "女款" };

  function read() {
    const data = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(data) ? data : [];
  }

  function write(records) {
    localStorage.setItem(storageKey, JSON.stringify(records));
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function render(container, topic, audience = "all") {
    if (!topic) {
      container.replaceChildren(element("p", "专题未发布、已停用，或此浏览器中没有该专题的演示数据。", "topic-preview-empty"));
      return;
    }

    const header = element("header", "", "topic-preview-header");
    header.append(element("p", topic.unitName || "待绑定单位"), element("h2", topic.name || "未命名专题"));
    if (topic.description) header.append(element("p", topic.description, "topic-preview-description"));

    const options = topic.type === "学校" ? { male: "男生清单", female: "女生清单" } : { male: "男款", female: "女款" };
    if (topic.items.some((item) => item.audience !== "all")) {
      const tabs = element("div", "", "topic-preview-tabs");
      for (const [value, label] of Object.entries({ all: "全部商品", ...options })) {
        const button = element("button", label, "ghost-btn tiny");
        button.type = "button";
        button.setAttribute("aria-pressed", String(value === audience));
        button.addEventListener("click", () => render(container, topic, value));
        if (value === audience) button.dataset.active = "true";
        tabs.append(button);
      }
      header.append(tabs);
    }
    container.replaceChildren(header);

    const groups = new Map();
    for (const item of topic.items) {
      if (audience !== "all" && item.audience !== "all" && item.audience !== audience) continue;
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push(item);
    }
    for (const [group, items] of groups) {
      const section = element("section", "", "topic-preview-group");
      section.append(element("h3", group));
      for (const item of items) {
        const row = element("article", "", "topic-preview-item");
        if (item.image) {
          const img = element("img", "", "topic-thumb");
          img.src = item.image;
          img.alt = "";
          row.append(img);
        }
        const details = element("div");
        details.append(element("strong", item.name), element("small", item.specs.join("、")));
        const labels = element("div", "", "topic-preview-labels");
        if (audience === "all" && item.audience !== "all") {
          labels.append(element("span", options[item.audience], "badge"));
        }
        if (topic.type === "学校" && item.required) {
          labels.append(element("span", "入学必备", "badge presale"));
        }
        if (labels.childElementCount) details.append(labels);
        const price = element("div", "", "topic-preview-price");
        price.append(element("strong", item.price), element("small", `建议数量 ${item.quantity}`));
        row.append(details, price);
        section.append(row);
      }
      container.append(section);
    }
    if (!groups.size) container.append(element("p", "此清单暂无商品。", "topic-preview-empty"));

    const rule = topic.type === "学校" && topic.items.some((item) => item.required)
      ? "还有入学必备用品未选时会提示，确认后可以继续结算。"
      : "可按需选购，实际购买数量由客户决定。";
    container.append(element("p", rule, "topic-preview-note"));
  }

  function initialize(samples) {
    if (localStorage.getItem(storageKey) === null) write(samples());
  }

  return { read, write, initialize, render, audiences };
})();

const publishedTopicPage = document.querySelector("#publishedTopic");
if (publishedTopicPage) {
  const id = new URLSearchParams(location.search).get("id");
  const showPublishedTopic = () => {
    let record;
    try {
      record = TopicPackagePreview.read().find((topic) => topic.id === id && topic.status === "published");
    } catch {
      // Missing or unavailable storage is shown as an unavailable topic.
    }
    TopicPackagePreview.render(publishedTopicPage, record?.publishedPreview);
    document.title = record?.name || "专题页预览";
  };
  showPublishedTopic();
  window.addEventListener("storage", showPublishedTopic);
}
