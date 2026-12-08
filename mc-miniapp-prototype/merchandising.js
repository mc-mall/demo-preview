const merchandisingStorageKey = "mc-mall-admin-merchandising-v1";
const demoStoreName = "澳设黑沙环门市";
const schoolArt = "../mc-mall-ui-demo-spec/demo/assets/products/";
const presaleAddonNote = "加购配件将随预售校服到齐后一起交付";
const demoMerchandising = [
  {
    id: "bundle-summer", type: "bundles", name: "圣若瑟夏季校服套装",
    unitId: "unit-sjs", categoryId: "cat-school-summer", saleType: "现售", price: 380,
    items: [
      { productId: "spu-sjs-shirt", quantity: 2, specs: ["SKU-SJS-SHIRT-WH-UN-SU", "SKU-SJS-SHIRT-BK-UN-SU"] },
      { productId: "spu-sjs-shorts", quantity: 1, specs: ["SKU-SJS-SHORTS-140", "SKU-SJS-SHORTS-150"] },
    ],
  },
  {
    id: "recommendation-summer", type: "recommendations",
    items: ["spu-sjs-shirt", "spu-sjs-shorts", "spu-uniform-socks", "spu-uniform-belt"].map((productId) => ({ productId })),
  },
  {
    id: "add-on-uniform", type: "checkoutAddons", name: "结算配件加购",
    items: [
      { productId: "spu-uniform-socks", price: 15, limit: 2 },
      { productId: "spu-uniform-belt", price: 39, limit: 1 },
    ],
  },
].map((record) => ({ ...record, status: "active", storeId: StoreDiscounts.demoStoreId }));

function merchandisingRecords(type) {
  let records = demoMerchandising;
  try {
    const stored = JSON.parse(localStorage.getItem(merchandisingStorageKey));
    if (Array.isArray(stored)) records = stored;
  } catch {
    // Standalone preview can use the demo records when storage is unavailable.
  }
  return records.filter((record) => record.type === type && record.status === "active" &&
    record.storeId === StoreDiscounts.demoStoreId);
}

function bundleProducts() {
  return merchandisingRecords("bundles").flatMap((record) => {
    if (!record.items?.length || !(Number(record.price) > 0)) return [];
    const items = record.items.map((item) => ({
      product: products.find((product) => product.id === item.productId),
      quantity: Number(item.quantity),
      specs: item.specs || [],
    }));
    if (items.some((item) => !item.product || !Number.isInteger(item.quantity) || item.quantity < 1)) return [];
    const thumb = /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(record.image || "") ? record.image : items[0].product.thumb;
    return [{
      id: record.id, spuCode: record.id, name: record.name, unitIds: [record.unitId],
      categoryId: record.categoryId === "cat-school-summer" ? "cat-school-short" : record.categoryId,
      status: record.saleType === "预售" ? "预售" : "在售", eta: record.deliveryDate,
      description: items.map((item) => `${item.product.name} × ${item.quantity}`).join(" · "),
      details: record.details, thumb, gallery: [thumb], bundle: items,
      skus: [{ id: record.id, price: Number(record.price), stock: 1, saleable: true }],
    }];
  });
}

function bundleChoices(product) {
  return product.bundle.map(({ product: member, quantity, specs }) => ({
    product: member, quantity, skus: member.skus.filter((sku) => specs.includes(sku.code)),
  }));
}

function bundleComponents(product, specs) {
  return bundleChoices(product).map(({ product: member, quantity, skus }) => ({
    product: member, quantity, sku: skus.find((sku) => sku.id === specs[member.id]),
  }));
}

function isSellable(product, sku) {
  return Boolean(sku?.saleable && sku.stock > 0 && ["在售", "预售"].includes(product.status));
}

function stockIssue(lines) {
  const used = new Map();
  for (const line of lines) {
    const parts = line.components || [{ product: line.product, sku: line.sku }];
    for (const { product, sku, quantity = 1 } of parts) {
      if (!isSellable(product, sku)) return `${product.name}${sku ? `（${sku.spec}）` : ""} 暂不可售，请调整规格或移除该商品`;
      const total = (used.get(sku.id) || 0) + line.qty * quantity;
      if (total > sku.stock) return `${product.name}（${sku.spec}）可售数量不足，请调整数量`;
      used.set(sku.id, total);
    }
  }
  return "";
}

function recommendationProducts(product) {
  const ids = new Set(merchandisingRecords("recommendations")
    .filter((record) => record.items.some((item) => item.productId === product.id))
    .flatMap((record) => record.items.map((item) => item.productId)));
  return products.filter((item) => item.id !== product.id && ids.has(item.id) && item.skus.some((sku) => isSellable(item, sku)));
}

function checkoutAddonOffers(rows, now = Date.now()) {
  if (!rows.some((row) => !row.product.bundle && row.product.checkoutAddonTrigger && isSellable(row.product, row.sku))) return new Map();
  const offers = new Map();
  for (const group of merchandisingRecords("checkoutAddons")) {
    if ((group.startsAt && Date.parse(group.startsAt + "+08:00") > now) ||
        (group.endsAt && Date.parse(group.endsAt + "+08:00") <= now)) continue;
    for (const item of group.items) {
      const product = products.find((entry) => entry.id === item.productId);
      if (product?.categoryId !== "cat-school-accessories" || product.status !== "在售" ||
          !product.skus.some((sku) => isSellable(product, sku))) continue;
      const price = StoreDiscounts.toCents(Number(item.price));
      const limit = Number(item.limit);
      if (!(price >= 0) || !Number.isInteger(limit) || limit < 1) continue;
      const current = offers.get(product.id);
      if (!current || price < current.price || (price === current.price && limit > current.limit)) {
        offers.set(product.id, { product, price, limit, groupId: group.id });
      }
    }
  }
  return offers;
}

function pricedAddons(selections, offers) {
  const used = new Map();
  const campaigns = StoreDiscounts.read();
  const now = Date.now();
  return selections.map((item) => {
    const product = getProduct(item.productId);
    const sku = getSku(product, item.skuId);
    const offer = offers.get(item.productId);
    const regularQuote = skuQuote(sku, StoreDiscounts.campaignFor(product, campaigns, now));
    const regular = regularQuote.payable;
    const discounted = offer ? Math.min(item.qty, Math.max(0, offer.limit - (used.get(product.id) || 0))) : 0;
    used.set(product.id, (used.get(product.id) || 0) + discounted);
    return {
      ...item, product, sku, offer, discounted, regular, regularQuote,
      total: discounted * (offer?.price ?? regular) + (item.qty - discounted) * regular,
    };
  });
}

function addonPriceDetails(item) {
  const suffix = item.product.id === "spu-uniform-socks" ? "双" : "件";
  const parts = [];
  if (item.discounted) parts.push(`加购价 ${money(item.offer.price / 100)} × ${item.discounted} ${suffix}`);
  if (item.qty > item.discounted) parts.push(`正常售价 ${money(item.regular / 100)} × ${item.qty - item.discounted} ${suffix}`);
  return parts.join(" · ");
}

function bundleArtwork(product) {
  const images = product.bundle.map((item) => item.product.thumb);
  const sources = product.thumb !== images[0] ? [product.thumb] : images.slice(0, 2);
  return `<span class="bundle-art">${sources.map((src) => `<img src="${escapeHtml(src)}" alt="" />`).join("")}</span>`;
}

function homeBundleCard(product) {
  return `<button class="home-bundle-card" type="button" data-product="${escapeHtml(product.id)}">
    ${bundleArtwork(product)}
    <span class="home-bundle-info">
      <small>${escapeHtml(getProductUnits(product))} · ${product.status === "预售" ? "预售" : "现货"}</small>
      <strong>${escapeHtml(product.name)}</strong>
      <span>${money(product.skus[0].price)} <small>/ 套</small></span>
    </span>
    <span class="home-bundle-arrow" aria-hidden="true">›</span>
  </button>`;
}

function componentDetails(components, sets) {
  return components.map(({ product, sku, quantity }) =>
    `${escapeHtml(product.name)} · ${escapeHtml(sku?.spec || "规格需重选")} × ${quantity * sets}`).join("<br>");
}

function bundleSkuLabels(skus) {
  const values = skus.map((sku) => sku.spec.split(" / "));
  if (values.length < 2 || values.some((parts) => parts.length !== values[0].length)) {
    return { common: "", options: skus.map((sku) => sku.spec) };
  }
  const common = values[0].map((part, index) =>
    index < values[0].length - 1 && values.every((parts) => parts[index] === part));
  return {
    common: values[0].filter((_, index) => common[index]).join(" · "),
    options: values.map((parts) => parts.filter((_, index) => !common[index]).join(" · ")),
  };
}

function renderBundleDetail(product) {
  const choices = bundleChoices(product);
  const sku = product.skus[0];
  const line = {
    productId: product.id, productName: product.name, skuId: sku.id,
    qty: selectedQty, specs: { ...selectedBundleSpecs },
  };
  const incomplete = choices.some(({ product: member }) => !selectedBundleSpecs[member.id]);
  const issue = incomplete ? "" : stockIssue(quoteCartLines([line]));
  $("#productDetail").innerHTML = `
    <div class="bundle-hero">${bundleArtwork(product)}</div>
    <article class="detail-card bundle-detail">
      <div class="price-row">${statusBadge(product.status === "预售" ? "预售" : "现货")}<span>${demoStoreName}</span></div>
      <h2>${escapeHtml(product.name)}</h2>
      <strong class="sale-price"><small>套餐价</small>${money(sku.price)} <small>/ 套</small></strong>
      ${product.eta ? `<p class="merch-note">预计到货 ${escapeHtml(product.eta)}</p>` : ""}
      ${product.details ? `<p class="bundle-description">${escapeHtml(product.details)}</p>` : ""}
      <h3 class="option-title">套餐组成与规格</h3>
      <div class="bundle-options">
        ${choices.map(({ product: member, skus, quantity }) => {
          const { common, options } = bundleSkuLabels(skus);
          const productId = escapeHtml(member.id);
          return `<div class="bundle-option">
            <img src="${member.thumb}" alt="" />
            <div class="bundle-option-content">
              <strong>${escapeHtml(member.name)}</strong>
              <small>每套 ${quantity} 件${common ? ` · ${escapeHtml(common)}` : ""}</small>
              <div class="bundle-sku-list" role="group" aria-label="${escapeHtml(member.name)}规格">
                ${skus.map((sku, index) => {
                  const available = isSellable(member, sku) && sku.stock >= quantity * selectedQty;
                  const skuId = escapeHtml(sku.id);
                  return `<label class="bundle-sku">
                    <input type="radio" id="bundle-sku-${productId}-${skuId}" name="bundle-sku-${productId}"
                      data-bundle-spec="${productId}" value="${skuId}" ${selectedBundleSpecs[member.id] === sku.id ? "checked" : ""}
                      aria-label="${escapeHtml(sku.spec)}${available ? "" : "，库存不足"}" ${available ? "" : "disabled"} />
                    <span>${escapeHtml(options[index])}${available ? "" : "（库存不足）"}</span>
                  </label>`;
                }).join("") || '<small>暂无可选规格</small>'}
              </div>
            </div>
          </div>`;
        }).join("")}
      </div>
      <div class="quantity-row">
        <span>购买套数</span>
        <div class="stepper"><button type="button" data-bundle-qty="-1" aria-label="减少套数">−</button><span>${selectedQty}</span><button type="button" data-bundle-qty="1" aria-label="增加套数">+</button></div>
      </div>
      <div class="summary-line"><span>套餐小计</span><strong>${money(sku.price * selectedQty)}</strong></div>
      <p class="merch-error" role="status" ${issue ? "" : "hidden"}>${escapeHtml(issue)}</p>
    </article>
    <div class="detail-actions bundle-actions">
      ${editingBundleLine ? `<button class="primary-action" type="button" data-bundle-save ${incomplete || issue ? "disabled" : ""}>保存套餐规格</button>` : `
        <button class="primary-action" type="button" data-add-cart ${incomplete || issue ? "disabled" : ""}>整套加入购物车</button>
        <button class="primary-action" type="button" data-buy-now ${incomplete || issue ? "disabled" : ""}>立即购买</button>`}
    </div>`;
  $("#productDetail").onchange = (event) => {
    if (event.target.dataset.bundleSpec === undefined) return;
    const { id, value, dataset } = event.target;
    selectedBundleSpecs[dataset.bundleSpec] = value;
    renderBundleDetail(product);
    document.getElementById(id)?.focus({ preventScroll: true });
  };
  document.querySelectorAll("[data-bundle-qty]").forEach((button) => button.addEventListener("click", () => {
    selectedQty = Math.max(1, selectedQty + Number(button.dataset.bundleQty));
    renderBundleDetail(product);
  }));
  $("[data-bundle-save]")?.addEventListener("click", () => {
    if (!saveCartLine(line, editingBundleLine)) navigate("cartView");
  });
  $("[data-add-cart]")?.addEventListener("click", () => saveCartLine(line));
  $("[data-buy-now]")?.addEventListener("click", () => startCheckout([line]));
}

function renderRecommendations(product) {
  const choices = recommendationProducts(product);
  if (!choices.length) return "";
  const campaigns = StoreDiscounts.read();
  const now = Date.now();
  const pages = [];
  for (let index = 0; index < choices.length; index += 6) {
    pages.push(choices.slice(index, index + 6));
  }
  return `<article class="detail-card merch-recommendations" aria-labelledby="merchRecommendationTitle">
    <div class="merch-recommendation-header">
      <h3 id="merchRecommendationTitle">搭配推荐</h3>
      ${pages.length > 1 ? `<div class="merch-recommendation-nav">
        <button type="button" data-recommend-page="-1" aria-controls="merchRecommendationPages" aria-label="上一页" aria-disabled="true">‹</button>
        <span data-recommend-position role="status">1 / ${pages.length}</span>
        <button type="button" data-recommend-page="1" aria-controls="merchRecommendationPages" aria-label="下一页">›</button>
      </div>` : ""}
    </div>
    <div id="merchRecommendationPages" class="${pages.length > 1 ? "merch-recommendation-pages" : ""}">
      ${pages.map((page) => `<div class="merch-recommendation-grid">
        ${page.map((item) => `<div class="merch-recommendation-card">
          <img src="${item.thumb}" alt="" />
          <strong class="merch-recommendation-name">${escapeHtml(item.name)}</strong>
          <div class="merch-recommendation-footer">
            ${renderListingPrice(listingQuote(item, campaigns, now))}
            <button class="merch-recommendation-cart" type="button" data-recommend="${item.id}"
              aria-label="选购${escapeHtml(item.name)}" aria-haspopup="dialog" aria-controls="merchSkuDialog">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l1.8 10.1a2 2 0 0 0 1.7 1.7h7.9a2 2 0 0 0 1.9-1.4L21 7H6.1M9 20h.01M17 20h.01"/></svg>
            </button>
          </div>
        </div>`).join("")}
      </div>`).join("")}
    </div>
  </article>`;
}

function bindRecommendations() {
  const section = $(".merch-recommendations");
  if (!section) return;
  section.querySelectorAll("[data-recommend]").forEach((button) => {
    button.addEventListener("click", () => openMerchSkuDialog(getProduct(button.dataset.recommend)));
  });

  const track = section.querySelector(".merch-recommendation-pages");
  if (!track) return;
  const pages = track.children.length;
  const previous = section.querySelector('[data-recommend-page="-1"]');
  const next = section.querySelector('[data-recommend-page="1"]');
  const position = section.querySelector("[data-recommend-position]");
  const currentPage = () => Math.round(track.scrollLeft / track.clientWidth);

  track.addEventListener("scroll", () => {
    const page = currentPage();
    const label = `${page + 1} / ${pages}`;
    if (position.textContent === label) return;
    position.textContent = label;
    previous.setAttribute("aria-disabled", String(page === 0));
    next.setAttribute("aria-disabled", String(page === pages - 1));
  }, { passive: true });

  [previous, next].forEach((button) => {
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      const page = currentPage() + Number(button.dataset.recommendPage);
      track.scrollTo({ left: page * track.clientWidth });
    });
  });
}

function openMerchSkuDialog(product, { offer, current, onSave, choices = [], rows = [] } = {}) {
  const dialog = $("#merchSkuDialog");
  const skuSelect = $("#merchSkuSelect");
  const quantity = $("#merchSkuQty");
  const skuOptions = product.skus.filter((sku) => isSellable(product, sku));
  const replaceSelection = (line) => current
    ? choices.map((item) => item === current ? line : item)
    : [...choices, line];
  const getLine = () => ({ productId: product.id, skuId: skuSelect.value, qty: Number(quantity.value) });
  $("#merchSkuTitle").textContent = product.name;
  $("#merchSkuHint").textContent = offer ? `每单前 ${offer.limit} 件享加购价，超出按正常售价。` : "";
  $("#merchSkuHint").hidden = !offer;
  skuSelect.innerHTML = skuOptions.map((sku) => `<option value="${sku.id}">${escapeHtml(sku.spec)}</option>`).join("");
  if (current && skuOptions.some((sku) => sku.id === current.skuId)) skuSelect.value = current.skuId;
  quantity.value = current?.qty || 1;
  const error = $("#merchSkuError");
  error.hidden = true;
  const confirm = $("#merchSkuConfirm");
  confirm.textContent = offer ? (current ? "保存加购调整" : "加入本次订单") : "加入购物车";
  const renderPrice = () => {
    error.hidden = true;
    const line = getLine();
    confirm.disabled = !line.skuId || !Number.isInteger(line.qty) || line.qty < 1;
    if (confirm.disabled) {
      $("#merchSkuPrice").textContent = "";
      return;
    }
    const sku = getSku(product, line.skuId);
    const preview = offer && pricedAddons(replaceSelection(line), new Map([[product.id, offer]]))
      .find((_, index) => current ? index === choices.indexOf(current) : index === choices.length);
    const price = skuQuote(sku, StoreDiscounts.campaignFor(product, StoreDiscounts.read(), Date.now()));
    $("#merchSkuPrice").textContent = preview
      ? `${addonPriceDetails(preview)} · 小计 ${money(preview.total / 100)}`
      : `小计 ${money(price.payable * line.qty / 100)}`;
  };
  skuSelect.onchange = renderPrice;
  quantity.oninput = renderPrice;
  confirm.onclick = () => {
    const line = getLine();
    const next = replaceSelection(line);
    const issue = offer
      ? stockIssue([...rows, ...quoteCartLines(next)])
      : saveCartLine(line, null, false);
    if (issue) {
      error.hidden = false;
      error.textContent = issue;
      return;
    }
    dialog.close();
    if (offer) onSave(next);
    else showToast("搭配商品已加入购物车");
  };
  renderPrice();
  dialog.showModal();
}

function renderCheckoutAddons({ offers, selections, addons, rows }) {
  const host = $("#checkoutAddons");
  if (!offers.size && !addons.length) {
    host.innerHTML = "";
    return;
  }
  const expired = addons.some((item) => !item.offer);
  host.innerHTML = `
    <section class="checkout-addons" aria-labelledby="checkoutAddonTitle">
      <h3 id="checkoutAddonTitle">结算加购 <small>可选</small></h3>
      ${checkoutSaleType === "预售" && offers.size ? `<p class="merch-note">${presaleAddonNote}</p>` : ""}
      ${expired ? '<p class="merch-error" role="status">部分配件已失去加购资格。请移除，或转入购物车按普通商品结算。</p>' : ""}
      <div class="merch-product-list">
        ${[...offers.values()].map(({ product, price, limit }) => `<div class="merch-product addon-offer">
          <img src="${product.thumb}" alt="" />
          <span><strong>${escapeHtml(product.name)}</strong><b>${money(price / 100)}</b> <del>${money(product.skus[0].price)}</del><small>每单限 ${limit} 件优惠</small></span>
          <button type="button" class="small-action" data-pick-addon="${product.id}">选加购</button>
        </div>`).join("")}
      </div>
      ${addons.length ? `<div class="chosen-addons">
        <h4>已选配件</h4>
        ${addons.map((item, index) => `<div class="summary-item merch-summary-item">
          <span>${escapeHtml(item.product.name)}
            <br><small>${escapeHtml(item.sku.spec)}</small>
            <br><small>${item.offer ? addonPriceDetails(item) : "加购优惠已失效"}</small>
          </span>
          <span class="merch-summary-end">
            ${item.offer ? `<strong>${money(item.total / 100)}</strong>` : ""}
            <span class="addon-edit-actions">
              ${item.offer ? `<button type="button" class="small-action" data-edit-addon="${index}">修改</button>` :
        `<button type="button" class="small-action" data-convert-addon="${index}">转入购物车</button>`}
              <button type="button" class="small-action" data-remove-addon="${index}">移除</button>
            </span>
          </span>
        </div>`).join("")}
      </div>` : ""}
    </section>`;
  const setSelections = (next) => {
    checkoutAddonSelections.set(checkoutSaleType, next);
    renderCheckout();
  };
  const open = (offer, current) => openMerchSkuDialog(offer.product, { offer, current, choices: selections, rows, onSave: setSelections });
  host.querySelectorAll("[data-pick-addon]").forEach((button) => button.addEventListener("click", () => {
    open(offers.get(button.dataset.pickAddon));
  }));
  host.querySelectorAll("[data-edit-addon]").forEach((button) => button.addEventListener("click", () => {
    const current = selections[Number(button.dataset.editAddon)];
    open(offers.get(current.productId), current);
  }));
  host.querySelectorAll("[data-remove-addon]").forEach((button) => button.addEventListener("click", () => {
    setSelections(selections.filter((_, index) => index !== Number(button.dataset.removeAddon)));
  }));
  host.querySelectorAll("[data-convert-addon]").forEach((button) => button.addEventListener("click", () => {
    const index = Number(button.dataset.convertAddon);
    const selection = selections[index];
    const issue = saveCartLine(selection, null, false, true);
    if (issue) {
      showToast(issue);
      return;
    }
    setSelections(selections.filter((_, position) => position !== index));
    showToast("配件已转入购物车，按普通商品结算");
  }));
}
