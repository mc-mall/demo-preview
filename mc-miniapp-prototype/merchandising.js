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

function isCheckoutAddonTrigger(row) {
  if (row.product.bundle) return !stockIssue([row]);
  return row.product.checkoutAddonTrigger && isSellable(row.product, row.sku);
}

function checkoutAddonOffers(rows, now = Date.now()) {
  if (!rows.some(isCheckoutAddonTrigger)) return new Map();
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

function merchSkuLabels(skus) {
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
          const { common, options } = merchSkuLabels(skus);
          const productId = escapeHtml(member.id);
          return `<div class="bundle-option">
            <img src="${member.thumb}" alt="" />
            <div class="bundle-option-content">
              <strong>${escapeHtml(member.name)}</strong>
              <small>每套 ${quantity} 件${common ? ` · ${escapeHtml(common)}` : ""}</small>
              <div class="merch-sku-list" role="group" aria-label="${escapeHtml(member.name)}规格">
                ${skus.map((sku, index) => {
                  const available = isSellable(member, sku) && sku.stock >= quantity * selectedQty;
                  const skuId = escapeHtml(sku.id);
                  return `<label class="merch-sku-choice">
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

function openMerchSkuDialog(product, { suggestedQuantity = 1, successMessage = "搭配商品已加入购物车" } = {}) {
  const dialog = $("#merchSkuDialog");
  const skuOptions = $("#merchSkuOptions");
  const decrease = $("#merchQtyMinus");
  const increase = $("#merchQtyPlus");
  const { common, options } = merchSkuLabels(product.skus);
  const defaultSku = product.skus.find((sku) => isSellable(product, sku));
  $("#merchSkuTitle").textContent = product.name;
  $("#merchSkuLabel").textContent = common ? `规格 · ${common}` : "规格";
  skuOptions.innerHTML = product.skus.map((sku, index) => {
    const available = isSellable(product, sku);
    return `<label class="merch-sku-choice">
      <input type="radio" name="merch-sku" value="${sku.id}"
        aria-label="${escapeHtml(sku.spec)}${available ? "" : "，缺货"}"
        ${sku.id === defaultSku?.id ? "checked" : ""} ${available ? "" : "disabled"} />
      <span>${escapeHtml(options[index])}${available ? "" : "（缺货）"}</span>
    </label>`;
  }).join("");

  let quantity = Math.min(suggestedQuantity, defaultSku?.stock || 1);
  const getSkuChoice = () => {
    const selected = skuOptions.querySelector("input:checked")?.value;
    return product.skus.find((sku) => sku.id === selected);
  };
  const error = $("#merchSkuError");
  const total = $("#merchSkuPrice");
  const confirm = $("#merchSkuConfirm");
  const renderPrice = () => {
    const sku = getSkuChoice();
    const stock = isSellable(product, sku) ? sku.stock : 0;
    $("#merchSkuQty").textContent = quantity;
    decrease.disabled = quantity <= 1;
    increase.disabled = quantity >= stock;
    confirm.disabled = quantity > stock;
    error.textContent = confirm.disabled ? "此规格库存不足，请调整数量或规格。" : "";
    error.hidden = !error.textContent;
    if (confirm.disabled) {
      total.textContent = "";
      return;
    }
    const price = skuQuote(sku, StoreDiscounts.campaignFor(product, StoreDiscounts.read(), Date.now()));
    total.textContent = `小计 ${money(price.payable * quantity / 100)}`;
  };
  skuOptions.onchange = renderPrice;
  decrease.onclick = () => {
    quantity -= 1;
    renderPrice();
  };
  increase.onclick = () => {
    quantity += 1;
    renderPrice();
  };
  confirm.onclick = () => {
    const issue = saveCartLine({ productId: product.id, skuId: getSkuChoice().id, qty: quantity }, null, false);
    if (issue) {
      error.hidden = false;
      error.textContent = issue;
      return;
    }
    dialog.close();
    showToast(successMessage);
  };
  renderPrice();
  dialog.showModal();
}

function saveCheckoutAddons(selections) {
  checkoutAddonSelections.set(checkoutSaleType, selections);
  renderCheckout();
}

function showCheckoutAddonOffers(state = checkoutState(), { editIndex, message = "" } = {}) {
  const dialog = $("#checkoutAddonDialog");
  const { offers, selections } = state;
  const current = selections[editIndex];
  const visibleOffers = current ? [offers.get(current.productId)].filter(Boolean) : [...offers.values()];
  if (!visibleOffers.length) {
    if (dialog.open) dialog.close();
    renderCheckout();
    showToast("本单暂无可加购商品");
    return;
  }

  $("#checkoutAddonDialogTitle").textContent = current ? "修改加购" : "顺手加购";
  $("#checkoutAddonSkip").textContent = current ? "取消" : "跳过加购";
  $("#checkoutAddonDialogHint").textContent = checkoutSaleType === "预售"
    ? presaleAddonNote + "。"
    : current ? "保存后同步更新本次订单。" : "确认后直接加入本次订单。";
  const status = $("#checkoutAddonDialogStatus");
  status.textContent = message;
  status.hidden = !message;
  const cards = $("#checkoutAddonOfferCards");
  cards.innerHTML = visibleOffers.map(({ product, price, limit }) => {
    const skus = product.skus;
    const availableSkus = skus.filter((sku) => isSellable(product, sku));
    const selectedSku = current?.skuId || (availableSkus.length === 1 ? availableSkus[0].id : "");
    const { common, options } = merchSkuLabels(skus);
    return `<article class="checkout-addon-offer" data-addon-offer="${product.id}">
      <div class="checkout-addon-offer-image">
        <img src="${product.thumb}" alt="" />
      </div>
      <div class="checkout-addon-offer-body">
        <h4>${escapeHtml(product.name)}</h4>
        <div class="checkout-addon-offer-price">
          <strong>${money(price / 100)}</strong><del data-offer-regular></del>
          <span>每单前 ${limit} 件享优惠</span>
        </div>
        <div>
          <span class="checkout-addon-field-title">规格${common ? ` · ${escapeHtml(common)}` : ""}</span>
          <div class="merch-sku-list" role="group" aria-label="${escapeHtml(product.name)}规格">
            ${skus.map((sku, index) => {
              const available = isSellable(product, sku);
              return `<label class="merch-sku-choice">
                <input type="radio" name="offer-sku-${product.id}" data-offer-sku value="${sku.id}"
                  aria-label="${escapeHtml(sku.spec)}${available ? "" : "，缺货"}"
                  ${sku.id === selectedSku ? "checked" : ""} ${available ? "" : "disabled"} />
                <span>${escapeHtml(options[index])}${available ? "" : "（缺货）"}</span>
              </label>`;
            }).join("")}
          </div>
        </div>
        <div class="checkout-addon-quantity">
          <span class="checkout-addon-field-title">数量</span>
          <div class="stepper" role="group" aria-label="${escapeHtml(product.name)}数量">
            <button type="button" data-offer-step="-1" aria-label="减少数量">−</button>
            <span data-offer-qty aria-live="polite"></span>
            <button type="button" data-offer-step="1" aria-label="增加数量">+</button>
          </div>
        </div>
        <p class="checkout-addon-offer-total" data-offer-total aria-live="polite"></p>
        <p class="merch-error" data-offer-error role="status" hidden></p>
        <button class="primary-action block" type="button" data-confirm-addon>${current ? "保存调整" : "加入本单"}</button>
      </div>
    </article>`;
  }).join("");

  cards.querySelectorAll("[data-addon-offer]").forEach((card) => {
    const productId = card.dataset.addonOffer;
    const offer = offers.get(productId);
    const qty = card.querySelector("[data-offer-qty]");
    const decrease = card.querySelector('[data-offer-step="-1"]');
    const increase = card.querySelector('[data-offer-step="1"]');
    const total = card.querySelector("[data-offer-total]");
    const regular = card.querySelector("[data-offer-regular]");
    const error = card.querySelector("[data-offer-error]");
    const confirm = card.querySelector("[data-confirm-addon]");
    const putLine = (list, line) => current
      ? list.map((item, index) => index === editIndex ? line : item)
      : [...list, line];
    let quantity = current?.qty || 1;
    const getLine = () => ({
      productId, skuId: card.querySelector("[data-offer-sku]:checked")?.value, qty: quantity,
    });
    const skus = offer.product.skus.filter((sku) => isSellable(offer.product, sku));
    const prices = skus.map((sku) => sku.price);
    let displayed;
    const preview = () => {
      const line = getLine();
      const sku = skus.find((entry) => entry.id === line.skuId);
      const regularPrice = sku?.price ?? Math.min(...prices);
      regular.textContent = money(regularPrice) + (!sku && Math.max(...prices) !== regularPrice ? " 起" : "");
      qty.textContent = quantity;
      decrease.disabled = quantity <= 1;
      increase.disabled = quantity >= (sku?.stock ?? Math.max(...skus.map((entry) => entry.stock)));
      confirm.disabled = !sku || quantity > sku.stock;
      error.textContent = line.skuId && confirm.disabled ? "此规格库存不足，请调整数量或规格。" : "";
      error.hidden = !error.textContent;
      if (confirm.disabled) {
        displayed = null;
        total.textContent = "";
        return;
      }
      displayed = pricedAddons(putLine(selections, line), offers).at(editIndex ?? -1);
      total.textContent = `${addonPriceDetails(displayed)} · 小计 ${money(displayed.total / 100)}`;
    };
    card.onchange = preview;
    decrease.onclick = () => {
      quantity -= 1;
      preview();
    };
    increase.onclick = () => {
      quantity += 1;
      preview();
    };
    confirm.onclick = () => {
      const refreshed = checkoutState();
      const activeOffer = refreshed.offers.get(productId);
      const line = getLine();
      const next = putLine(refreshed.selections, line);
      const updated = pricedAddons(next, refreshed.offers).at(editIndex ?? -1);
      if (!activeOffer || offer.groupId !== activeOffer.groupId || offer.price !== activeOffer.price ||
          offer.limit !== activeOffer.limit || displayed.total !== updated.total ||
          displayed.discounted !== updated.discounted || displayed.regular !== updated.regular) {
        showCheckoutAddonOffers(refreshed, { editIndex, message: "加购优惠有变动，请重新确认。" });
        return;
      }
      const issue = stockIssue([...refreshed.rows, ...quoteCartLines(next)]);
      if (issue) {
        error.textContent = issue;
        error.hidden = false;
        return;
      }
      dialog.close();
      saveCheckoutAddons(next);
      $("#checkoutItems").scrollIntoView({ block: "start" });
      showToast(current ? "已更新加购配件" : "配件已加入本单");
    };
    preview();
  });

  const nav = $("#checkoutAddonOfferNav");
  nav.hidden = visibleOffers.length < 2;
  nav.querySelectorAll("[data-addon-slide]").forEach((button) => {
    button.onclick = () => cards.scrollBy({ left: Number(button.dataset.addonSlide) * cards.clientWidth });
  });
  if (!dialog.open) dialog.showModal();
  cards.scrollTo({ left: 0, behavior: "instant" });
}

function renderCheckoutAddons({ offers, selections, addons }) {
  const host = $("#checkoutAddons");
  host.innerHTML = offers.size ? `<div class="checkout-addon-entry">
    <span id="checkoutAddonTitle">结算加购</span>
    <button type="button" class="small-action" data-open-checkout-addons aria-haspopup="dialog">查看加购商品</button>
  </div>` : "";
  host.querySelector("[data-open-checkout-addons]")?.addEventListener("click", () => showCheckoutAddonOffers());

  if (!addons.length && !(checkoutSaleType === "预售" && offers.size)) return;
  const items = $("#checkoutItems");
  items.insertAdjacentHTML("beforeend", `
    ${checkoutSaleType === "预售" && offers.size ? `<p class="merch-note">${presaleAddonNote}</p>` : ""}
    ${addons.some((item) => !item.offer) ? '<p class="merch-error" role="status">部分配件已失去加购资格。请移除，或转入购物车按普通商品结算。</p>' : ""}
    ${addons.map((item, index) => `<div class="summary-item merch-summary-item checkout-addon-item">
      <span><small class="checkout-addon-tag">加购</small> ${escapeHtml(item.product.name)}
        <br><small>${escapeHtml(item.sku.spec)} × ${item.qty}</small>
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
    </div>`).join("")}`);
  items.querySelectorAll("[data-edit-addon]").forEach((button) => button.addEventListener("click", () => {
    showCheckoutAddonOffers(checkoutState(), { editIndex: Number(button.dataset.editAddon) });
  }));
  items.querySelectorAll("[data-remove-addon]").forEach((button) => button.addEventListener("click", () => {
    saveCheckoutAddons(selections.filter((_, index) => index !== Number(button.dataset.removeAddon)));
  }));
  items.querySelectorAll("[data-convert-addon]").forEach((button) => button.addEventListener("click", () => {
    const index = Number(button.dataset.convertAddon);
    const selection = selections[index];
    const issue = saveCartLine(selection, null, false, true);
    if (issue) {
      showToast(issue);
      return;
    }
    saveCheckoutAddons(selections.filter((_, position) => position !== index));
    showToast("配件已转入购物车，按普通商品结算");
  }));
}
