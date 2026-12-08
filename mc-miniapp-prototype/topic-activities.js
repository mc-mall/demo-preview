const topicStorageKey = "mc-mall-admin-topic-packages-v1";
const topicHeroImage = "./assets/mc-campaign-hero.jpg";
const topicDemoUnits = [{ id: "unit-boc", name: "中国银行澳门分行" }];

const demoTopic = {
  id: "school-sjs-intake",
  unitId: "unit-sjs",
  storeId: StoreDiscounts.demoStoreId,
  status: "published",
  publishedPreview: {
    name: "圣若瑟新生入学选购",
    type: "学校",
    unitName: "圣若瑟教区中学",
    description: "按男生或女生清单查看入学用品，再选择适合的尺码和数量。",
    items: [
      { productId: "spu-sjs-shirt", quantity: 3, audience: "all", required: true },
      { productId: "spu-sjs-shorts", quantity: 2, audience: "male", required: true },
      { productId: "spu-topic-sjs-skirt", quantity: 2, audience: "female", required: true },
      { productId: "spu-topic-sjs-pe", quantity: 2, audience: "all", required: true },
      { productId: "spu-topic-sjs-shoes", quantity: 1, audience: "all", required: true },
      { productId: "spu-uniform-socks", quantity: 3, audience: "all" },
      { productId: "spu-topic-sjs-bag", quantity: 1, audience: "all" },
      { productId: "spu-topic-sjs-hat", quantity: 1, audience: "all" },
    ],
  },
};

function topicCatalogProducts() {
  const school = "unit-sjs";
  const enterprise = "unit-boc";
  const uniforms = "cat-school-short";
  const accessories = "cat-school-accessories";
  const sportswear = "cat-original-tshirt";
  const entries = [
    { code: "SJS-SKIRT", name: "圣若瑟夏季校服裙", label: "校服裙", unit: school, category: uniforms, price: 198, specs: ["130", "140", "150"] },
    { code: "SJS-PE", name: "圣若瑟运动短袖", label: "运动服", unit: school, category: sportswear, price: 148, specs: ["130", "140", "150"] },
    { code: "SJS-SHOES", name: "黑色学生皮鞋", label: "皮鞋", unit: school, category: accessories, price: 248, specs: ["32", "33", "34"] },
    { code: "SJS-BAG", name: "圣若瑟学生书包", unit: school, category: accessories, price: 238, specs: ["藏青 / 标准款"], image: "a004-backpack.svg" },
    { code: "SJS-HAT", name: "圣若瑟遮阳帽", label: "帽子", unit: school, category: accessories, price: 68, specs: ["均码"] },
    { code: "BOC-SHIRT-M", name: "中银男款长袖工衣衬衫", label: "衬衫", unit: enterprise, category: uniforms, price: 168, specs: ["M", "L", "XL"] },
    { code: "BOC-SHIRT-F", name: "中银女款长袖工衣衬衫", label: "衬衫", unit: enterprise, category: uniforms, price: 168, specs: ["S", "M", "L"] },
    { code: "BOC-TROUSERS", name: "中银通用工衣长裤", label: "长裤", unit: enterprise, category: sportswear, price: 198, specs: ["S", "M", "L"] },
  ];
  return entries.map(({ code, name, label, unit, category, price, specs, image }) => {
    const id = "spu-topic-" + code.toLowerCase();
    const thumb = image ? schoolArt + image : makeThumb("#e6f4ff", "#1769A8", label);
    return {
      id, name, thumb, spuCode: "SPU-" + code, unitIds: [unit], categoryId: category,
      status: "在售", gallery: [thumb], description: name,
      skus: specs.map((spec, index) => ({
        id: `${id}-${index + 1}`, code: `SKU-${code}-${index + 1}`,
        spec, price, originalPrice: price, stock: 30, saleable: true,
      })),
    };
  });
}

let activeTopicId = "";
let topicAudience = "all";
const topicOrderDrafts = new Map();

function publishedTopics() {
  let records;
  try {
    const raw = localStorage.getItem(topicStorageKey);
    records = raw === null ? [demoTopic] : JSON.parse(raw);
  } catch {
    records = [demoTopic];
  }
  return (Array.isArray(records) ? records : [])
    .filter((record) => record?.status === "published" && record.storeId === StoreDiscounts.demoStoreId &&
      record.publishedPreview?.name && Array.isArray(record.publishedPreview.items))
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

function writeTopicRoute(params) {
  params.set("topic", activeTopicId);
  if (topicAudience !== "all") params.set("audience", topicAudience);
}

function readTopicRoute(params) {
  activeTopicId = params.get("topic") || "";
  topicAudience = ["male", "female"].includes(params.get("audience")) ? params.get("audience") : "all";
}

function renderHomeTopics() {
  const topics = publishedTopics();
  $("#homeTopicSection").hidden = topics.length === 0;
  const container = $("#homeTopics");
  container.innerHTML = topics.map(({ id, publishedPreview: topic }) => `
    <button class="home-topic-card ${topic.type === "学校" ? "school-topic" : ""}" type="button" data-topic-id="${escapeHtml(id)}">
      <span class="home-topic-info">
        <small>${escapeHtml(topic.unitName)}</small>
        <strong>${escapeHtml(topic.name)}</strong>
        <span>查看选购清单 <span aria-hidden="true">›</span></span>
      </span>
      ${topic.type === "学校" ? `<img src="${topicHeroImage}" alt="" />` : ""}
    </button>`).join("");
  container.querySelectorAll("[data-topic-id]").forEach((button) => button.addEventListener("click", () => {
    activeTopicId = button.dataset.topicId;
    topicAudience = "all";
    navigate("topicView", { backTo: "homeView" });
  }));
}

function topicItemMarkup(item, audiences, campaigns, now) {
  const catalogProduct = getProduct(item.productId);
  const product = catalogProduct?.bundle ? null : catalogProduct;
  const available = Boolean(product?.skus.some((sku) => isSellable(product, sku)));
  const name = product?.name || item.name || "商品暂不可用";
  const quantity = Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
  const audienceLabel = topicAudience === "all" && item.audience !== "all" ? audiences[item.audience] : "";
  const quote = available && listingQuote(product, campaigns, now);

  return `<article class="topic-item">
    <span class="topic-item-thumb">${product ? `<img src="${escapeHtml(product.thumb)}" loading="lazy" alt="" />` : ""}</span>
    <div class="topic-item-info">
      ${product ? `<button class="topic-item-name" type="button" data-product="${escapeHtml(product.id)}">${escapeHtml(name)}</button>` : `<strong>${escapeHtml(name)}</strong>`}
      <span class="topic-item-tags">
        ${audienceLabel ? `<span>${audienceLabel}</span>` : ""}
        ${available && product.status === "预售" ? statusBadge("预售") : ""}
        <span>建议数量 ${quantity}</span>
      </span>
      ${available && product.eta ? `<small>预计 ${escapeHtml(product.eta)} 到货</small>` : ""}
      <div class="topic-item-purchase">
        ${available ? renderListingPrice(quote) : '<span class="topic-unavailable">暂不可购买</span>'}
        ${available ? `<button type="button" class="topic-buy" data-topic-buy="${escapeHtml(product.id)}" data-quantity="${quantity}"
          aria-label="选择${escapeHtml(name)}的规格">选规格</button>` : ""}
      </div>
    </div>
  </article>`;
}

function renderTopicActivity() {
  const container = $("#topicContent");
  const record = publishedTopics().find(({ id }) => id === activeTopicId);
  const topic = record?.publishedPreview;
  if (!topic) {
    container.innerHTML = '<div class="empty-state topic-empty">该专题暂不可查看。<button class="text-btn" type="button" data-topic-home>返回首页</button></div>';
    container.querySelector("[data-topic-home]").addEventListener("click", () => navigate("homeView"));
    return;
  }

  const school = topic.type === "学校";
  const audiences = { all: "全部", male: school ? "男生清单" : "男款", female: school ? "女生清单" : "女款" };
  const filtered = topic.items.filter((item) => topicAudience === "all" || !item.audience || item.audience === "all" || item.audience === topicAudience);
  const campaigns = StoreDiscounts.read();
  const now = Date.now();
  const bundles = school && topicAudience === "all"
    ? bundleProducts().filter((product) => product.unitIds.includes(record.unitId)) : [];
  const order = school && filtered.length ? renderTopicOrder(filtered, audiences, campaigns, now) : "";

  container.innerHTML = `
    <header class="${school ? "topic-order-title" : "topic-hero"}">
      <div>
        <span>${escapeHtml(topic.unitName)}</span>
        <h2>${escapeHtml(topic.name)}</h2>
        ${topic.description ? `<p>${escapeHtml(topic.description)}</p>` : ""}
      </div>
    </header>
    ${topic.items.some((item) => item.audience === "male" || item.audience === "female") ? `
      <div class="topic-audiences" role="group" aria-label="适用清单">
        ${Object.entries(audiences).map(([value, label]) => `
          <button type="button" data-topic-audience="${value}" aria-pressed="${String(topicAudience === value)}">${label}</button>`).join("")}
      </div>` : ""}
    ${order}
    ${!school && filtered.length ? `<section class="topic-group">
      <h3>选购清单</h3>
      <div>${filtered.map((item) => topicItemMarkup(item, audiences, campaigns, now)).join("")}</div>
    </section>` : ""}
    ${filtered.length ? "" : '<div class="empty-state">这个清单暂无商品。</div>'}
    ${bundles.length ? `<section class="topic-group topic-bundles"><h3>本校固定套餐</h3><div class="home-bundles">${bundles.map(homeBundleCard).join("")}</div></section>` : ""}
  `;

  container.querySelectorAll("[data-topic-audience]").forEach((button) => button.addEventListener("click", () => {
    topicAudience = button.dataset.topicAudience;
    renderTopicActivity();
    container.querySelector('[aria-pressed="true"]')?.focus();
    syncBrowseRoute();
  }));
  bindProductClicks();
  const form = container.querySelector(".topic-order-form");
  if (form) bindTopicOrder(form);
  container.querySelectorAll("[data-topic-buy]").forEach((button) => button.addEventListener("click", () => {
    openMerchSkuDialog(getProduct(button.dataset.topicBuy), {
      suggestedQuantity: Number(button.dataset.quantity),
      successMessage: "已加入购物车",
    });
  }));
}

function renderTopicOrder(items, audiences, campaigns, now) {
  const draft = topicOrderDrafts.get(activeTopicId);
  const table = (title, rows) => rows.length ? `
    <table class="topic-order-table">
      <caption>${title}</caption>
      <colgroup><col class="topic-order-product-col"><col class="topic-order-price-col">
        <col class="topic-order-suggested-col"><col class="topic-order-size-col"><col class="topic-order-qty-col"></colgroup>
      <thead><tr>
        <th scope="col">商品</th><th scope="col">单价<span>MOP</span></th><th scope="col">建议<br>数量</th>
        <th scope="col">尺码</th><th scope="col">数量</th>
      </tr></thead>
      <tbody>${rows.map((item) => topicOrderRow(item, audiences, campaigns, now, draft?.get(item.productId))).join("")}</tbody>
    </table>` : "";

  return `
    <form class="topic-order-form" novalidate>
      ${table("入学必备", items.filter((item) => item.required))}
      ${table("按需选购", items.filter((item) => !item.required))}
      <div class="topic-order-footer">
        <p class="topic-order-error" role="alert" hidden></p>
        <div class="topic-order-summary">
          <output aria-live="polite"><span data-topic-count>已选 0 件</span><strong data-topic-subtotal>MOP 0</strong></output>
          <button class="primary-action" type="submit" disabled>加入购物车</button>
        </div>
      </div>
    </form>`;
}

function topicOrderRow(item, audiences, campaigns, now, selection) {
  const product = getProduct(item.productId);
  const skus = product && !product.bundle ? product.skus : [];
  const available = skus.some((sku) => isSellable(product, sku));
  const name = product?.name || item.name || "商品暂不可用";
  const suggested = Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
  const audience = topicAudience === "all" ? audiences[item.audience] : "";
  const quote = available && listingQuote(product, campaigns, now);
  const { options } = merchSkuLabels(skus);
  const skuId = selection?.skuId ?? (available && skus.length === 1 ? skus[0].id : "");

  return `<tr data-topic-row="${escapeHtml(item.productId)}">
    <th scope="row">
      <div class="topic-order-product">
        ${product ? `<img src="${escapeHtml(product.thumb)}" loading="lazy" alt="" />` : ""}
        <div>
          ${product ? `<button class="topic-item-name" type="button" data-product="${escapeHtml(product.id)}">${escapeHtml(name)}</button>` : escapeHtml(name)}
          ${audience && item.audience !== "all" ? `<small>${audience}</small>` : ""}
          ${product?.status === "预售" ? `<small>预售${product.eta ? ` · ${escapeHtml(product.eta)}` : ""}</small>` : ""}
        </div>
      </div>
    </th>
    <td data-topic-unit-price>${available ? `${quote.payable / 100}${quote.from}` : "—"}</td>
    <td>${suggested}</td>
    ${available ? `
      <td>
        <select data-topic-size aria-label="${escapeHtml(name)}尺码">
          <option value="">请选择</option>
          ${skus.map((sku, index) => {
            const sellable = isSellable(product, sku);
            return `<option value="${escapeHtml(sku.id)}"${sku.id === skuId && sellable ? " selected" : ""}
              ${sellable ? "" : " disabled"}>${escapeHtml(options[index])}${sellable ? "" : "（缺货）"}</option>`;
          }).join("")}
        </select>
      </td>
      <td><input data-topic-qty type="number" min="0" step="1" inputmode="numeric" placeholder="—"
        value="${escapeHtml(selection?.quantity || "")}" aria-label="${escapeHtml(name)}数量"></td>`
      : '<td colspan="2" class="topic-unavailable">暂不可购买</td>'}
  </tr>`;
}

function bindTopicOrder(form) {
  const draft = topicOrderDrafts.get(activeTopicId) || new Map();
  topicOrderDrafts.set(activeTopicId, draft);
  const count = form.querySelector("[data-topic-count]");
  const subtotal = form.querySelector("[data-topic-subtotal]");
  const message = form.querySelector(".topic-order-error");
  const submit = form.querySelector("button[type='submit']");
  const rows = Array.from(form.querySelectorAll("[data-topic-qty]"), (quantity) => {
    const row = quantity.closest("tr");
    return {
      quantity,
      size: row.querySelector("[data-topic-size]"),
      price: row.querySelector("[data-topic-unit-price]"),
      product: getProduct(row.dataset.topicRow),
    };
  });

  function collectOrder() {
    let total = 0;
    let pieces = 0;
    let hasQuantity = false;
    let issue;
    const lines = [];
    const campaigns = StoreDiscounts.read();
    const now = Date.now();
    for (const { product, size, quantity, price } of rows) {
      const sku = product.skus.find((option) => option.id === size.value);
      const listing = listingQuote(product, campaigns, now);
      const quote = sku && skuQuote(sku, listing.campaign);
      price.textContent = quote ? String(quote.payable / 100) : `${listing.payable / 100}${listing.from}`;
      const qty = quantity.value === "" ? 0 : quantity.valueAsNumber;
      if (qty === 0 && !quantity.validity.badInput) continue;
      hasQuantity = true;
      if (!Number.isSafeInteger(qty) || qty < 1) {
        issue ??= { field: quantity, text: `请填写「${product.name}」的有效数量。` };
        continue;
      }
      if (!isSellable(product, sku)) {
        issue ??= { field: size, text: `请选择「${product.name}」可购买的尺码。` };
        continue;
      }
      if (qty > sku.stock) {
        issue ??= { field: quantity, text: `「${product.name}」所选尺码库存不足。` };
        continue;
      }
      lines.push({ productId: product.id, skuId: sku.id, qty });
      pieces += qty;
      total += quote.payable * qty;
    }
    submit.disabled = !hasQuantity;
    count.textContent = `已选 ${pieces} 件`;
    subtotal.textContent = money(total / 100);
    return { lines, issue };
  }

  form.addEventListener("input", (event) => {
    const row = rows.find(({ size, quantity }) => event.target === size || event.target === quantity);
    if (!row) return;
    draft.set(row.product.id, { skuId: row.size.value, quantity: row.quantity.value });
    form.querySelector("[aria-invalid='true']")?.removeAttribute("aria-invalid");
    message.hidden = true;
    collectOrder();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { lines, issue } = collectOrder();
    const error = issue?.text || (lines.length ? saveCartLines(lines, null, false) : "");
    message.hidden = !error;
    message.textContent = error;
    if (issue) {
      issue.field.setAttribute("aria-invalid", "true");
      issue.field.focus();
    }
    if (error || !lines.length) return;
    for (const { productId } of lines) draft.delete(productId);
    renderTopicActivity();
    showToast("已加入购物车");
  });

  collectOrder();
}
