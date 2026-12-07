const merchandisingSections = {
  bundles: {
    title: "固定套餐", newLabel: "新建套餐", itemLabel: "套餐组成",
    description: "选择本店商品，设置每套件数、可选规格和整套售价。",
    statuses: ["草稿", "已上架", "已下架"], activate: "上架", deactivate: "下架",
    columns: ["套餐名称", "适用学校 / 团体", "套餐售价", "销售类型", "状态", "最近更新", "操作"],
  },
  recommendations: {
    title: "关联推荐", newLabel: "新建关联组", itemLabel: "关联商品",
    description: "同组商品在各自详情页互相推荐，客户按单买售价选购。",
    statuses: ["草稿", "已启用", "已停用"], activate: "启用", deactivate: "停用",
    columns: ["关联组名称", "组内商品", "状态", "最近更新", "操作"],
  },
  checkoutAddons: {
    title: "结算加购", newLabel: "新建加购组", itemLabel: "加购配件",
    description: "为本次结算中的指定校服单品配置可加购配件、优惠价和每单额度。",
    statuses: ["草稿", "待生效", "生效中", "已到期", "已停用"], activate: "发布", deactivate: "停用",
    columns: ["加购组名称", "触发单品", "加购配件", "状态", "生效时间（澳门）", "最近更新", "操作"],
  },
};
const merchandisingStorageKey = "mc-mall-admin-merchandising-v1";
const merchEditor = document.querySelector("#merchEditor");
const merchForm = document.querySelector("#merchForm");
const merchEditorBody = document.querySelector("#merchEditorBody");
const merchError = document.querySelector("#merchError");
const merchPicker = document.querySelector("#merchPicker");
const merchPickerSearch = merchPicker.querySelector("input[type=search]");
const merchPreview = document.querySelector("#merchPreview");
const merchPreviewBody = document.querySelector("#merchPreviewBody");
const merchConfirm = document.querySelector("#merchConfirm");
let merchDraft;
let merchSelection;
let merchPendingChange;
let merchStatusTimer;

function initialMerchandising() {
  const common = {
    storeId: StoreDiscounts.demoStoreId, status: "active",
    updatedAt: "2026-12-03T02:00:00Z",
    history: [{ action: "初始化演示配置", operator: "演示数据", at: "2026-12-03T02:00:00Z" }],
  };
  return [
    { ...common, id: "bundle-summer", type: "bundles", name: "圣若瑟夏季校服套装",
      unitId: "unit-sjs", categoryId: "cat-school-summer", saleType: "现售", deliveryDate: "",
      price: "380", image: "", details: "短袖衬衫两件搭配夏季短裤一件，规格按每项可选范围选购。",
      items: [
        { productId: "spu-sjs-shirt", quantity: "2", specs: ["SKU-SJS-SHIRT-WH-UN-SU", "SKU-SJS-SHIRT-BK-UN-SU"] },
        { productId: "spu-sjs-shorts", quantity: "1", specs: ["SKU-SJS-SHORTS-140", "SKU-SJS-SHORTS-150"] },
      ] },
    { ...common, id: "bundle-winter", type: "bundles", status: "draft", name: "濠江冬季校服套装",
      unitId: "unit-ho-kong", categoryId: "cat-school", saleType: "预售", deliveryDate: "",
      price: "699", image: "", details: "两件冬季外套组合，待门店确认预计交期。",
      items: [{ productId: "spu-winter-coat", quantity: "2", specs: ["SKU-COAT-NV-2026"] }] },
    { ...common, id: "recommendation-summer", type: "recommendations", name: "圣若瑟夏季校服搭配",
      items: ["spu-sjs-shirt", "spu-sjs-shorts", "spu-uniform-socks"].map((productId) => ({ productId })) },
    { ...common, id: "add-on-uniform", type: "checkoutAddons", name: "校服订单配件加购",
      startsAt: "2026-12-03T10:00", endsAt: "", triggers: ["spu-sjs-shirt", "spu-winter-coat"],
      items: [
        { productId: "spu-uniform-socks", price: "15", limit: "2" },
        { productId: "spu-uniform-belt", price: "39", limit: "1" },
      ] },
  ];
}

function readMerchandising() {
  try {
    const records = JSON.parse(localStorage.getItem(merchandisingStorageKey));
    if (Array.isArray(records)) return records;
  } catch {
    // Keep demo records available if browser storage is disabled.
  }
  return initialMerchandising();
}

function canUseMerchandising(type, action = "view") {
  const employee = getEmployeeById(currentEmployeeId);
  const role = getRoleById(employee?.roleId);
  return Boolean(employee?.status === "启用" && employee.storeIds.includes(currentStoreId) &&
    role?.status === "启用" && role.permissions.pages.includes(type) &&
    role.permissions.apis.includes(type + "_view") && role.permissions.apis.includes(type + "_" + action));
}

function updateMerchandisingAccess() {
  updateDiscountAccess();
  const canSeeAddons = canUseMerchandising("checkoutAddons");
  document.querySelector('[data-page="discounts"]').hidden = !canUseDiscounts();
  document.querySelector("#discountNav").classList.toggle("hidden", !canUseDiscounts() && !canSeeAddons);
  for (const type of Object.keys(merchandisingSections)) {
    const canView = canUseMerchandising(type);
    document.querySelector(`[data-page="${type}"]`).hidden = !canView;
    if (!merchPage(type).classList.contains("hidden")) {
      if (canView) renderMerchandising(type);
      else navigateToPage("dashboard");
    }
  }
}

function merchPage(type) {
  return document.querySelector(`[data-merch-page="${type}"]`);
}

function storeMerchProducts() {
  return getStoreDiscountProducts();
}

function merchProduct(id) {
  return products.find((product) => product.id === id && (product.storeId || StoreDiscounts.demoStoreId) === currentStoreId);
}

function isMerchAccessory(product) {
  return product.categoryId === "cat-school-accessories";
}

function isMerchUniform(product) {
  const schoolCategory = getCategoryPath(product.categoryId).split(" / ")[0] === "校服产品";
  const schoolUnit = product.unitIds.some((id) => units.some((unit) => unit.id === id && unit.type === "学校"));
  return !isMerchAccessory(product) && (schoolCategory || schoolUnit);
}

function merchSaleType(product) {
  return product.status === "预售" ? "预售" : "现售";
}

function canSellMerchSku(product, sku, quantity = 1) {
  return ["上架", "预售"].includes(product.status) && sku.saleable && sku.stock >= quantity;
}

function isMerchSaleable(product) {
  return product?.skus.some((sku) => canSellMerchSku(product, sku));
}

function merchPrice(value) {
  return "MOP " + Number(value).toFixed(2);
}

function merchCents(value) {
  return Math.round(Number(value) * 100);
}

function validMerchPrice(value) {
  return /^\d+(\.\d{1,2})?$/.test(value) && Number.isSafeInteger(merchCents(value)) && merchCents(value) > 0;
}

function validMerchQuantity(value) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

function merchRange(product) {
  const prices = product.skus.map((sku) => sku.price);
  if (!prices.length) return "—";
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high ? merchPrice(low) : `${merchPrice(low)} – ${high.toFixed(2)}`;
}

function merchTimestamp(value) {
  return value ? Date.parse(value + "+08:00") : NaN;
}

function merchDate(value) {
  return value ? value.replace("T", " ").slice(0, 16) : "—";
}

function merchUpdated(record) {
  return merchDate(new Date(Date.parse(record.updatedAt) + 8 * 3600_000).toISOString());
}

function merchStatus(record) {
  const section = merchandisingSections[record.type];
  if (record.status === "draft") return "草稿";
  if (record.status === "inactive") return section.statuses.at(-1);
  if (record.type !== "checkoutAddons") return section.statuses[1];
  const now = Date.now();
  if (merchTimestamp(record.startsAt) > now) return "待生效";
  if (merchTimestamp(record.endsAt) <= now) return "已到期";
  return "生效中";
}

function merchBadge(status) {
  const style = ["已上架", "已启用", "生效中"].includes(status) ? "up" : status === "待生效" ? "presale" : "";
  return `<span class="badge ${style}">${escapeHtml(status)}</span>`;
}

function merchRecord(type, id) {
  return readMerchandising().find((record) => record.type === type && record.id === id && record.storeId === currentStoreId);
}

function merchListCells(record) {
  const names = record.items.map((item) => merchProduct(item.productId)?.name || "商品不可用").join("、");
  const summary = `<strong>${escapeHtml(record.name)}</strong>`;
  const state = `<td>${merchBadge(merchStatus(record))}</td>`;
  if (record.type === "bundles") {
    return `<td>${summary}<small>${record.items.length} 款组成商品</small></td>
      <td>${escapeHtml(units.find((unit) => unit.id === record.unitId)?.name || "—")}</td>
      <td>${validMerchPrice(record.price) ? merchPrice(record.price) + " / 套" : "—"}</td>
      <td>${escapeHtml(record.saleType)}${record.deliveryDate ? `<small>预计 ${escapeHtml(record.deliveryDate)}</small>` : ""}</td>${state}`;
  }
  if (record.type === "recommendations") {
    return `<td>${summary}</td><td>${record.items.length} 款商品<small class="merch-ellipsis" title="${escapeHtml(names)}">${escapeHtml(names)}</small></td>${state}`;
  }
  return `<td>${summary}</td><td>${record.triggers.length} 款</td><td>${record.items.length} 款</td>${state}
    <td>${escapeHtml(merchDate(record.startsAt))}<small>${record.endsAt ? "至 " + escapeHtml(merchDate(record.endsAt)) : "长期有效"}</small></td>`;
}

function renderMerchandising(type) {
  if (!canUseMerchandising(type)) return;
  const page = merchPage(type);
  const section = merchandisingSections[type];
  const search = page.querySelector("input[type=search]")?.value || "";
  const status = page.querySelector("select[data-merch-status]")?.value || "";
  const records = readMerchandising().filter((record) => record.type === type && record.storeId === currentStoreId);
  if (!page.firstElementChild) {
    page.innerHTML = `<section class="content-panel merch-panel">
      <div class="panel-head">
        <div><h3>${section.title}</h3><p class="form-hint">${section.description}</p></div>
        <button class="primary-btn compact" type="button" data-merch-action="new">${section.newLabel}</button>
      </div>
      <div class="filter-row merch-filter">
        <label class="search-box"><span>⌕</span><input type="search" placeholder="搜索名称" aria-label="搜索${section.title}名称" /></label>
        <select data-merch-status aria-label="筛选状态"><option value="">全部状态</option>${section.statuses.map((value) => `<option>${value}</option>`).join("")}</select>
      </div>
      <p class="merch-list-message" role="status" hidden></p>
      <div class="table-wrap"><table class="merch-table"><thead><tr>${section.columns.map((name) => `<th scope="col">${name}</th>`).join("")}</tr></thead><tbody></tbody></table></div>
      <div id="${type}Pagination" class="pagination-bar"></div>
    </section>`;
  }
  const canEdit = canUseMerchandising(type, "edit");
  const canPublish = canUseMerchandising(type, "publish");
  page.querySelector('[data-merch-action="new"]').hidden = !canEdit;
  const matches = records.filter((record) =>
    record.name.toLowerCase().includes(search.trim().toLowerCase()) && (!status || merchStatus(record) === status));
  matches.sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
  const result = getPageSlice(matches, type);
  page.querySelector("tbody").innerHTML = result.rows.map((record) => {
    const inactive = record.status !== "active" || merchStatus(record) === "已到期";
    const canEditRecord = canEdit && (record.status !== "active" || canPublish);
    const action = inactive ? section.activate : section.deactivate;
    const validation = record.status === "active" ? merchValidation(record) : null;
    const hasItemIssues = validation && (validation.items.length || validation.triggers.length);
    return `<tr data-record-id="${escapeHtml(record.id)}">
      ${merchListCells(record)}
      <td>${escapeHtml(merchUpdated(record))}${hasItemIssues ? '<small class="merch-warning-text">商品需核对</small>' : ""}</td>
      <td><div class="row-actions">
        <button class="text-btn" type="button" data-merch-action="edit">${canEditRecord ? "编辑" : "查看"}</button>
        <button class="text-btn" type="button" data-merch-action="preview">预览</button>
        ${canPublish ? `<button class="text-btn ${inactive ? "" : "danger-text"}" type="button" data-merch-action="${inactive ? "activate" : "deactivate"}">${action}</button>` : ""}
      </div></td></tr>`;
  }).join("") || `<tr><td colspan="${section.columns.length}" class="merch-empty">${records.length ? "没有符合筛选条件的配置" : "本店暂无配置"}</td></tr>`;
  renderPagination(type, result.total, result.totalPages);
  if (type === "checkoutAddons") {
    clearTimeout(merchStatusTimer);
    const now = Date.now();
    const next = Math.min(...records.filter((record) => record.status === "active")
      .flatMap((record) => [merchTimestamp(record.startsAt), merchTimestamp(record.endsAt)])
      .filter((at) => at > now));
    if (Number.isFinite(next)) merchStatusTimer = setTimeout(() => {
      if (!page.classList.contains("hidden")) renderMerchandising(type);
    }, Math.min(next - now, 2_147_483_647));
  }
}

function merchValidation(record) {
  const result = { fields: [], items: [], triggers: [] };
  const { type, items } = record;
  if (!record.name.trim()) result.fields.push("请填写名称。");
  if (type === "bundles") {
    if (!units.some((unit) => unit.id === record.unitId)) result.fields.push("请选择适用学校或团体。");
    if (!categories.some((category) => category.id === record.categoryId)) result.fields.push("请选择商城类目。");
    if (!validMerchPrice(record.price)) result.fields.push("套餐价需大于 0，最多保留两位小数。");
    if (record.saleType === "预售" && !record.deliveryDate) result.fields.push("请填写预售套餐的预计交付日期。");
  }
  if (type === "checkoutAddons") {
    if (!Number.isFinite(merchTimestamp(record.startsAt))) result.fields.push("请填写生效时间。");
    if (record.endsAt && !(merchTimestamp(record.endsAt) > merchTimestamp(record.startsAt))) {
      result.fields.push("结束时间须晚于生效时间。");
    } else if (record.endsAt && merchTimestamp(record.endsAt) <= Date.now()) {
      result.fields.push("结束时间已过，请调整活动时间。");
    }
    if (!record.triggers.length) result.fields.push("请添加至少一个触发校服单品。");
    for (const id of record.triggers) {
      const product = merchProduct(id);
      if (!product || !isMerchUniform(product) || !isMerchSaleable(product)) {
        result.triggers.push({ id, message: "触发单品已不可售或不再属于校服，请调整选品。" });
      }
    }
  }
  const min = type === "recommendations" ? 2 : 1;
  if (new Set(items.map((item) => item.productId)).size < min) {
    result.fields.push(type === "recommendations" ? "请添加至少两个不同的本店商品。" : "请添加至少一个商品。");
  }
  for (const item of items) {
    const product = merchProduct(item.productId);
    const issues = [];
    if (!product) issues.push("商品不存在或不属于当前门店。");
    else if (type === "bundles") {
      const skus = item.specs.map((code) => product.skus.find((sku) => sku.code === code));
      if (!isMerchSaleable(product)) issues.push("商品已下架或无可售规格。");
      if (merchSaleType(product) !== record.saleType) issues.push("组成项与套餐的销售类型不同。");
      if (!validMerchQuantity(item.quantity)) issues.push("每套件数须为正整数。");
      if (!skus.length) issues.push("请选择至少一个规格。");
      if (skus.some((sku) => !sku)) issues.push("有已选规格失效，请移除后重选。");
      if (skus.some((sku) => sku && !canSellMerchSku(product, sku, Number(item.quantity)))) {
        issues.push("有已选规格停售或可售数量不足。");
      }
    } else if (type === "checkoutAddons") {
      const eligible = product.status === "上架" && isMerchSaleable(product);
      if (!isMerchAccessory(product) || !eligible) issues.push("请选择可销售的现货配件。");
      if (!validMerchPrice(item.price)) issues.push("加购价需大于 0，最多保留两位小数。");
      else if (product.skus.some((sku) => canSellMerchSku(product, sku) && merchCents(item.price) >= merchCents(sku.price))) {
        issues.push("加购价须低于各可选规格的正常售价。");
      }
      if (!validMerchQuantity(item.limit)) issues.push("每单优惠件数须为正整数。");
    }
    if (issues.length) result.items.push({ id: item.productId, message: issues.join(" ") });
  }
  return result;
}

function merchOptions(entries, selected, placeholder) {
  return (placeholder ? `<option value="">${placeholder}</option>` : "") + entries.map(([id, name]) =>
    `<option value="${escapeHtml(id)}"${id === selected ? " selected" : ""}>${escapeHtml(name)}</option>`).join("");
}

function merchField(label, key, content) {
  return `<label class="merch-field" for="merch-${key}"><span>${label}</span>${content}</label>`;
}

function merchInput(record, key, type = "text", attrs = "") {
  return `<input id="merch-${key}" name="${key}" type="${type}" value="${escapeHtml(record[key] || "")}" ${attrs} />`;
}

function emptyMerchRecord(type) {
  const record = { type, name: "", storeId: currentStoreId, items: [], status: "draft", history: [] };
  if (type === "bundles") Object.assign(record, { unitId: "", categoryId: "", price: "", saleType: "现售", deliveryDate: "", image: "", details: "" });
  if (type === "checkoutAddons") Object.assign(record, { startsAt: "", endsAt: "", triggers: [] });
  return record;
}

function renderMerchFields(record) {
  const name = merchField("名称", "name", merchInput(record, "name", "text", 'maxlength="60" required'));
  if (record.type === "recommendations") return name;
  if (record.type === "checkoutAddons") {
    return name + merchField("生效时间（澳门）", "startsAt", merchInput(record, "startsAt", "datetime-local", "required")) +
      merchField("结束时间（可选）", "endsAt", merchInput(record, "endsAt", "datetime-local"));
  }
  return name + merchField("适用学校 / 团体", "unitId",
    `<select id="merch-unitId" name="unitId" required>${merchOptions(units.map((unit) => [unit.id, unit.name]), record.unitId, "请选择")}</select>`) +
    merchField("商城类目", "categoryId",
      `<select id="merch-categoryId" name="categoryId" required>${merchOptions(categories.map((cat) => [cat.id, getCategoryPath(cat.id)]), record.categoryId, "请选择")}</select>`) +
    merchField("套餐售价（MOP / 套）", "price", merchInput(record, "price", "text", 'inputmode="decimal" required placeholder="0.00"')) +
    merchField("销售类型", "saleType", `<select id="merch-saleType" name="saleType">${merchOptions([["现售", "现售"], ["预售", "预售"]], record.saleType)}</select>`) +
    `<div id="merchDeliveryField" ${record.saleType === "预售" ? "" : "hidden"}>${merchField("预计交付日期", "deliveryDate", merchInput(record, "deliveryDate", "date"))}</div>
    <div class="merch-display-media">
      <div id="merchCover" class="merch-cover"></div>
      <div>${merchField("套餐主图", "image", '<input id="merch-image" type="file" accept="image/jpeg,image/png,image/webp" />')}
        <p class="form-hint">支持 JPG、PNG、WebP，最大 1 MB。未上传时使用首件商品主图。</p>
        <button class="text-btn" type="button" data-merch-editor-action="clear-image"${record.image ? "" : " hidden"}>移除自定义主图</button>
      </div>
    </div>
    <div class="merch-wide">${merchField("套餐详情", "details", `<textarea id="merch-details" name="details" rows="3" maxlength="2000" placeholder="填写套餐介绍、尺码或交付说明">${escapeHtml(record.details)}</textarea>`)}</div>`;
}

function merchEditorSection(title, key, hint) {
  return `<section class="merch-form-section">
    <div class="merch-section-title"><div><h4>${title}</h4><p class="form-hint">${hint}</p></div>
      <button class="ghost-btn compact" type="button" data-merch-editor-action="pick" data-scope="${key}">添加商品</button>
    </div><div id="merch-${key}-rows"></div>
  </section>`;
}

function merchHistory(record) {
  if (!record.history.length) return "";
  const entries = [...record.history].reverse().map((entry) =>
    `<li><strong>${escapeHtml(entry.action)}</strong><span>${escapeHtml(entry.operator)}</span><time datetime="${escapeHtml(entry.at)}">${escapeHtml(merchUpdated({ updatedAt: entry.at }))}</time></li>`).join("");
  return `<details class="merch-form-section merch-history"><summary>操作记录</summary><ul>${entries}</ul></details>`;
}

function openMerchEditor(type, record) {
  if (!canUseMerchandising(type)) return;
  const canPublish = canUseMerchandising(type, "publish");
  const editable = canUseMerchandising(type, "edit") && (record?.status !== "active" || canPublish);
  if (!record && !editable) return;
  merchDraft = { record: record ? structuredClone(record) : emptyMerchRecord(type), editable };
  const section = merchandisingSections[type];
  document.querySelector("#merchEditorTitle").textContent = record ? (editable ? "编辑" : "查看") + section.title : section.newLabel;
  document.querySelector("#merchEditorStore").textContent = getStoreById(currentStoreId)?.name || "";
  const hints = {
    bundles: "每项可设置件数和规格，可调整商城展示顺序。",
    recommendations: "至少两款不同商品。同组商品互相推荐，可调整推荐顺序。",
    checkoutAddons: "每款配件设置每单优惠件数上限，超额件数按正常售价计价。",
  };
  merchEditorBody.innerHTML = `<fieldset class="merch-editor-fields" ${editable ? "" : "disabled"}>
    <section class="merch-form-section"><h4>基本信息</h4><div class="merch-fields">${renderMerchFields(merchDraft.record)}</div>
      ${type === "bundles" ? '<p class="merch-rule-note">评审演示 · 组成项采用相同销售类型，现售与预售混配规则待确认。</p>' : ""}
    </section>
    ${type === "checkoutAddons" ? merchEditorSection("触发校服单品", "triggers", "仅当指定校服单品参与本次结算时触发。固定套餐内的校服不触发。") : ""}
    ${merchEditorSection(section.itemLabel, "items", hints[type])}
    </fieldset>${merchHistory(merchDraft.record)}`;
  const active = record?.status === "active";
  document.querySelector("#merchEditorActions").innerHTML = `
    <button class="ghost-btn" type="button" data-close-merch>${editable ? "取消" : "关闭"}</button>
    <button class="ghost-btn" type="button" data-merch-editor-action="preview">客户视角预览</button>
    ${editable && !active ? '<button class="ghost-btn" type="submit" value="draft">保存草稿</button>' : ""}
    ${editable && canPublish ? `<button class="primary-btn" type="submit" value="activate">${active ? "保存更新" : section.activate}</button>` : ""}`;
  merchError.textContent = "";
  renderMerchItems();
  merchEditorBody.scrollTop = 0;
  merchEditor.showModal();
}

function merchItemLabel(product, id) {
  const image = product?.thumb ? `<img class="merch-thumb" src="${escapeHtml(product.thumb)}" alt="" />` : "";
  return `<div class="merch-item-name">${image}<div><strong>${escapeHtml(product?.name || "商品不可用")}</strong><small>${escapeHtml(product?.spuCode || id)}</small></div></div>`;
}

function merchItemActions(index, count, ordered = true) {
  return `<div class="merch-item-actions">
    ${ordered ? `<button class="ghost-btn tiny" type="button" data-merch-editor-action="up" aria-label="上移第 ${index + 1} 项"${index === 0 ? " disabled" : ""}>上移</button>
    <button class="ghost-btn tiny" type="button" data-merch-editor-action="down" aria-label="下移第 ${index + 1} 项"${index === count - 1 ? " disabled" : ""}>下移</button>` : ""}
    <button class="text-btn danger-text" type="button" data-merch-editor-action="remove">移除</button>
  </div>`;
}

function merchItemFields(type, item, product) {
  if (type === "bundles") {
    const skus = product?.skus || [];
    const missing = item.specs.filter((code) => !skus.some((sku) => sku.code === code));
    const choices = [...skus.map((sku) => ({ code: sku.code, name: sku.spec, unavailable: !canSellMerchSku(product, sku) })),
      ...missing.map((code) => ({ code, name: code, unavailable: true }))];
    return `<div class="merch-item-fields">
      <label class="merch-field"><span>每套件数</span><input type="number" min="1" step="1" data-item-field="quantity" value="${escapeHtml(item.quantity)}" /></label>
      <fieldset class="merch-specs"><legend>可选规格</legend>
        ${choices.map((sku) => `<label class="check-line"><input type="checkbox" data-item-field="specs" value="${escapeHtml(sku.code)}" ${item.specs.includes(sku.code) ? "checked" : ""} /> <span>${escapeHtml(sku.name)}${sku.unavailable ? "（不可用）" : ""}</span></label>`).join("") || '<small>暂无规格</small>'}
      </fieldset>
    </div>`;
  }
  if (type === "checkoutAddons") {
    const specs = product?.skus.map((sku) => `${escapeHtml(sku.spec)} · ${merchPrice(sku.price)}${canSellMerchSku(product, sku) ? "" : "（不可用）"}`).join("<br>") || "—";
    return `<div class="merch-item-fields merch-addon-fields">
      <label class="merch-field"><span>加购价（MOP）</span><input type="text" inputmode="decimal" data-item-field="price" value="${escapeHtml(item.price)}" /></label>
      <label class="merch-field"><span>每单优惠上限</span><input type="number" min="1" step="1" data-item-field="limit" value="${escapeHtml(item.limit)}" /></label>
      <div><span class="merch-spec-label">规格与正常售价</span><small>${specs}</small></div>
    </div>`;
  }
  return "";
}

function merchCover(record) {
  return record.image || merchProduct(record.items[0]?.productId)?.thumb || "";
}

function renderMerchCover(record) {
  const cover = document.querySelector("#merchCover");
  if (!cover) return;
  const image = merchCover(record);
  cover.innerHTML = image ? `<img src="${escapeHtml(image)}" alt="套餐主图预览" />` : "<span>主图</span>";
  document.querySelector('[data-merch-editor-action="clear-image"]').hidden = !record.image;
}

function renderMerchIssues() {
  const record = merchDraft.record;
  const issues = merchValidation(record);
  for (const row of merchEditorBody.querySelectorAll("[data-merch-item]")) {
    const group = row.dataset.merchItem;
    const index = Number(row.dataset.index);
    const id = group === "items" ? record.items[index].productId : record.triggers[index];
    const fieldIssue = issues[group].find((issue) => issue.id === id)?.message || "";
    const product = merchProduct(id);
    const filtered = group === "items" && record.type === "recommendations" && product && !isMerchSaleable(product);
    const message = fieldIssue || (filtered ? "该商品当前不可售，客户详情页会过滤此推荐。" : "");
    row.querySelector(".merch-item-warning").textContent = message;
    row.classList.toggle("merch-item-invalid", Boolean(message));
  }
}

function renderMerchItems() {
  const { record, editable } = merchDraft;
  document.querySelector("#merch-items-rows").innerHTML = record.items.map((item, index) => {
    const product = merchProduct(item.productId);
    return `<article class="merch-item" data-merch-item="items" data-index="${index}">
      <div class="merch-item-header">${merchItemLabel(product, item.productId)}
        ${product ? `<span class="badge">${escapeHtml(product.status)}</span>` : ""}
        ${editable ? merchItemActions(index, record.items.length) : ""}
      </div>${merchItemFields(record.type, item, product)}
      <p class="merch-item-warning"></p>
    </article>`;
  }).join("") || '<p class="merch-empty">尚未添加商品</p>';
  if (record.type === "checkoutAddons") {
    document.querySelector("#merch-triggers-rows").innerHTML = record.triggers.map((id, index) =>
      `<article class="merch-item" data-merch-item="triggers" data-index="${index}">
        <div class="merch-item-header">${merchItemLabel(merchProduct(id), id)}${editable ? merchItemActions(index, record.triggers.length, false) : ""}</div>
        <p class="merch-item-warning"></p>
      </article>`).join("") || '<p class="merch-empty">尚未添加触发单品</p>';
  }
  renderMerchCover(record);
  renderMerchIssues();
}

function openMerchPicker(scope) {
  merchSelection = { scope, selected: new Set(), page: 1 };
  const label = scope === "triggers" ? "触发校服单品" : merchandisingSections[merchDraft.record.type].itemLabel;
  document.querySelector("#merchPickerTitle").textContent = "选择" + label;
  merchPickerSearch.value = "";
  renderMerchPicker();
  merchPicker.showModal();
  merchPickerSearch.focus();
}

function renderMerchPicker() {
  const { scope, selected } = merchSelection;
  const record = merchDraft.record;
  const keyword = merchPickerSearch.value.trim().toLowerCase();
  const existing = new Set(scope === "triggers" ? record.triggers : record.items.map((item) => item.productId));
  const matches = storeMerchProducts().filter((product) => {
    if (existing.has(product.id)) return false;
    if (scope === "triggers" && (!isMerchUniform(product) || !isMerchSaleable(product))) return false;
    if (scope === "items" && record.type === "checkoutAddons" &&
        (!isMerchAccessory(product) || product.status !== "上架" || !isMerchSaleable(product))) return false;
    return [product.name, product.spuCode, ...product.skus.map((sku) => sku.code)].join(" ").toLowerCase().includes(keyword);
  });
  const last = Math.max(1, Math.ceil(matches.length / 8));
  const page = Math.min(last, Math.max(1, merchSelection.page));
  merchSelection.page = page;
  merchPicker.querySelector("tbody").innerHTML = matches.slice((page - 1) * 8, page * 8).map((product) => `<tr>
    <td><input type="checkbox" value="${escapeHtml(product.id)}" aria-label="选择${escapeHtml(product.name)}" ${selected.has(product.id) ? "checked" : ""} /></td>
    <td>${merchItemLabel(product, product.id)}</td><td>${escapeHtml(product.status)}</td><td>${merchRange(product)}</td>
    </tr>`).join("") || '<tr><td colspan="4" class="merch-empty">暂无符合条件的本店商品</td></tr>';
  document.querySelector("#merchPickerPage").textContent = `${page} / ${last} 页 · 共 ${matches.length} 款`;
  merchPicker.querySelector('[data-merch-picker-page="-1"]').disabled = page === 1;
  merchPicker.querySelector('[data-merch-picker-page="1"]').disabled = page === last;
  updateMerchPickerCount();
}

function updateMerchPickerCount() {
  const count = merchSelection.selected.size;
  document.querySelector("#merchPickedCount").textContent = `已选 ${count} 款`;
  document.querySelector("#merchPickerAdd").disabled = count === 0;
}

function addMerchPickedProducts() {
  const { record, editable } = merchDraft;
  if (!editable || record.storeId !== currentStoreId || !canUseMerchandising(record.type, "edit")) return;
  for (const id of merchSelection.selected) {
    const product = merchProduct(id);
    if (!product) continue;
    if (merchSelection.scope === "triggers") {
      record.triggers.push(id);
    } else {
      const item = { productId: id };
      if (record.type === "bundles") Object.assign(item, { quantity: "1", specs: product.skus
        .filter((sku) => canSellMerchSku(product, sku)).map((sku) => sku.code) });
      if (record.type === "checkoutAddons") Object.assign(item, { price: "", limit: "1" });
      record.items.push(item);
    }
  }
  merchPicker.close();
  renderMerchItems();
}

function merchValidationMessages(record) {
  const issues = merchValidation(record);
  return [...issues.fields, ...[...issues.triggers, ...issues.items].map((issue) =>
    `${merchProduct(issue.id)?.name || issue.id} · ${issue.message}`)];
}

function saveMerchRecord(record, intent) {
  const { type } = record;
  const section = merchandisingSections[type];
  const previous = record.id && merchRecord(type, record.id);
  if (record.storeId !== currentStoreId || (record.id && !previous)) return "配置已变更，请返回列表重新打开。";
  if (record.id && JSON.stringify(previous.history) !== JSON.stringify(record.history)) return "配置已更新，请返回列表重新打开。";
  if (intent === "draft" && (!canUseMerchandising(type, "edit") || previous?.status === "active")) return "当前账号无法保存此草稿。";
  if (intent !== "draft" && !canUseMerchandising(type, "publish")) return "当前账号无法操作此状态。";
  if (intent === "activate") {
    const [issue] = merchValidationMessages(record);
    if (issue) return issue;
  }
  if (!record.name.trim()) return "请输入名称后再保存。";
  const nextStatus = { draft: "draft", activate: "active", deactivate: "inactive" }[intent];
  const action = intent === "draft" ? "保存草稿" : intent === "deactivate" ? section.deactivate :
    previous?.status === "active" && merchStatus(previous) !== "已到期" ? "保存更新" : section.activate;
  const updatedAt = new Date().toISOString();
  const next = { ...record, id: record.id || crypto.randomUUID(), status: nextStatus, updatedAt,
    history: [...record.history, { action, operator: getEmployeeById(currentEmployeeId).name, at: updatedAt }] };
  if (type === "bundles" && next.saleType === "现售") next.deliveryDate = "";
  const records = readMerchandising().filter((item) => item.id !== next.id || item.storeId !== currentStoreId);
  try {
    localStorage.setItem(merchandisingStorageKey, JSON.stringify([...records, next]));
  } catch {
    return "浏览器存储空间不足或不可用。请缩小主图后重试。";
  }
  renderMerchandising(type);
  showMerchListMessage(type, action + "成功");
  return "";
}

function showMerchListMessage(type, message, error = false) {
  const element = merchPage(type).querySelector(".merch-list-message");
  element.textContent = message;
  element.classList.toggle("merch-list-error", error);
  element.hidden = !message;
}

function confirmMerchStatus(record, intent) {
  const section = merchandisingSections[record.type];
  const label = intent === "activate" ? section.activate : section.deactivate;
  const button = document.querySelector("#merchConfirmButton");
  document.querySelector("#merchConfirmTitle").textContent = "确认" + label;
  document.querySelector("#merchConfirmMessage").textContent = `是否${label}「${record.name}」？`;
  button.textContent = "确认" + label;
  button.classList.toggle("danger-btn", intent === "deactivate");
  merchPendingChange = { record, intent };
  merchConfirm.returnValue = "";
  merchConfirm.showModal();
}

function merchPreviewBundle(record) {
  const cover = merchCover(record);
  const delivery = record.saleType === "预售" ? ` · 预计 ${escapeHtml(record.deliveryDate || "待确认")} 交付` : "";
  return `<div class="merch-preview-hero">
    ${cover ? `<img class="merch-preview-image" src="${escapeHtml(cover)}" alt="套餐主图" />` : ""}
    <div><h4>${escapeHtml(record.name || "未命名套餐")}</h4><p>${escapeHtml(getStoreById(record.storeId)?.name || "")} · ${escapeHtml(record.saleType)}${delivery}</p>
      <strong>${validMerchPrice(record.price) ? merchPrice(record.price) + " / 套" : "套餐价待填写"}</strong></div>
  </div>
  ${record.details ? `<p class="merch-preview-details">${escapeHtml(record.details)}</p>` : ""}
  <h4>套餐组成</h4>
  ${record.items.map((item) => {
    const product = merchProduct(item.productId);
    const skus = item.specs.map((code) => product?.skus.find((sku) => sku.code === code)).filter(Boolean);
    return `<article class="merch-item">
      <div class="merch-item-header">${merchItemLabel(product, item.productId)}<span>× ${escapeHtml(item.quantity || "—")}</span></div>
      <p class="form-hint">${skus.map((sku) => escapeHtml(sku.spec)).join("、") || "规格待配置"}</p>
    </article>`;
  }).join("") || '<p class="merch-empty">尚未添加商品</p>'}`;
}

function merchPreviewRecommendations(record) {
  const members = record.items.map((item) => merchProduct(item.productId)).filter(isMerchSaleable);
  return `<label class="merch-field">模拟打开商品详情<select id="merchRecommendationSource" ${members.length ? "" : "disabled"}>
    ${merchOptions(members.map((product) => [product.id, product.name]), "", members.length ? "" : "暂无可售商品")}
  </select></label>
  <div class="merch-preview-results" id="merchRecommendationResults"></div>`;
}

function updateMerchRecommendationPreview(record) {
  const source = document.querySelector("#merchRecommendationSource").value;
  const matches = record.items.filter((item) => item.productId !== source)
    .map((item) => merchProduct(item.productId)).filter(isMerchSaleable);
  document.querySelector("#merchRecommendationResults").innerHTML = matches.length && source ? `<h4>搭配推荐</h4>
    <p class="form-hint">客户可分别选购，按商品正常售价计算。</p>
    ${matches.map((product) => `<article class="merch-item"><div class="merch-item-header">${merchItemLabel(product, product.id)}<b>${merchRange(product)}</b></div></article>`).join("")}` :
    '<p class="merch-empty">此商品详情页没有可展示的推荐</p>';
}

function merchPreviewAddons(record) {
  const triggers = record.triggers.map(merchProduct).filter(isMerchSaleable).map((product) => [product.id, product.name + " · " + merchSaleType(product)]);
  return `<label class="merch-field">模拟本次结算商品<select id="merchPreviewTrigger">
    ${merchOptions([...triggers, ["only-bundle", "仅含固定套餐（套餐内有校服）"], ["no-trigger", "未选中触发校服单品"]], triggers[0]?.[0] || "no-trigger")}
  </select></label>
  <p class="merch-list-message" id="merchPreviewNotice" role="status"></p>
  <div id="merchPreviewOffer" class="merch-preview-results">
    <h4>可选加购配件</h4>
    ${record.items.map((item) => {
      const product = merchProduct(item.productId);
      const skus = product?.status === "上架" && isMerchAccessory(product) ? product.skus.filter((sku) => canSellMerchSku(product, sku)) : [];
      if (!skus.length || !validMerchPrice(item.price) || !validMerchQuantity(item.limit)) return "";
      return `<article class="merch-item merch-preview-addon" data-preview-product="${escapeHtml(product.id)}">
        <div class="merch-item-header">${merchItemLabel(product, product.id)}<b>${merchPrice(item.price)} / 件</b></div>
        <p class="form-hint">每单最多 ${item.limit} 件享加购价，超额按正常售价。</p>
        <div class="merch-preview-selection">
          <label class="merch-field"><span>规格</span><select data-preview-sku>${merchOptions(skus.map((sku) => [sku.code, sku.spec]), "")}</select></label>
          <label class="merch-field"><span>加购数量</span><input type="number" min="0" step="1" value="0" data-preview-qty /></label>
        </div>
        <p data-preview-price class="merch-preview-price"></p>
      </article>`;
    }).filter(Boolean).join("") || '<p class="merch-empty">当前无可预览的配件</p>'}
    <p class="merch-preview-total">配件小计 <strong id="merchPreviewTotal"></strong></p>
    <p class="form-hint">本预览按每款单规格试算。跨规格额度、多组重叠、限时折扣及免运规则待确认。</p>
  </div>`;
}

function updateMerchAddonPreview(record) {
  const trigger = merchProduct(document.querySelector("#merchPreviewTrigger").value);
  const eligible = isMerchSaleable(trigger);
  const notice = document.querySelector("#merchPreviewNotice");
  notice.hidden = eligible && trigger.status !== "预售";
  notice.textContent = eligible ? "加购配件将随预售校服到齐后一起交付，包含按正常售价计价的超额件数。" : "本次结算未包含指定校服单品，不展示加购配件。";
  document.querySelector("#merchPreviewOffer").hidden = !eligible;
  if (!eligible) return;
  let total = 0;
  let hasInvalidQuantity = false;
  for (const row of merchPreviewBody.querySelectorAll("[data-preview-product]")) {
    const item = record.items.find((entry) => entry.productId === row.dataset.previewProduct);
    const product = merchProduct(item.productId);
    const sku = product.skus.find((entry) => entry.code === row.querySelector("[data-preview-sku]").value);
    const quantityInput = row.querySelector("[data-preview-qty]");
    quantityInput.max = sku.stock;
    const quantity = quantityInput.valueAsNumber;
    const output = row.querySelector("[data-preview-price]");
    const invalid = !Number.isInteger(quantity) || quantity < 0 || quantity > sku.stock;
    output.classList.toggle("merch-warning-text", invalid);
    if (invalid) {
      hasInvalidQuantity = true;
      output.textContent = `请输入 0 到 ${sku.stock} 之间的整数，该规格当前可售 ${sku.stock} 件。`;
      continue;
    }
    const discounted = Math.min(quantity, Number(item.limit));
    const regular = quantity - discounted;
    const subtotal = discounted * merchCents(item.price) + regular * merchCents(sku.price);
    total += subtotal;
    output.textContent = `${discounted} 件 × ${merchPrice(item.price)} + ${regular} 件 × ${merchPrice(sku.price)} = ${merchPrice(subtotal / 100)}`;
  }
  document.querySelector("#merchPreviewTotal").textContent = hasInvalidQuantity ? "请调整数量" : merchPrice(total / 100);
}

function openMerchPreview(record) {
  if (!canUseMerchandising(record.type) || record.storeId !== currentStoreId) return;
  const issues = merchValidationMessages(record);
  const render = { bundles: merchPreviewBundle, recommendations: merchPreviewRecommendations, checkoutAddons: merchPreviewAddons };
  merchPreviewBody.innerHTML = `<div class="merch-preview-summary">${merchBadge(record.id ? merchStatus(record) : "未保存")}
    <span>模拟客户页面</span></div>
    ${issues.length ? `<details class="merch-preview-warning"><summary>${issues.length} 项配置待核对</summary><ul>${issues.map((issue) => `<li>${escapeHtml(issue)}</li>`).join("")}</ul></details>` : ""}
    ${render[record.type](record)}`;
  merchPreviewBody.oninput = null;
  if (record.type === "recommendations") {
    merchPreviewBody.oninput = () => updateMerchRecommendationPreview(record);
    updateMerchRecommendationPreview(record);
  }
  if (record.type === "checkoutAddons") {
    merchPreviewBody.oninput = () => updateMerchAddonPreview(record);
    updateMerchAddonPreview(record);
  }
  merchPreview.showModal();
  merchPreviewBody.scrollTop = 0;
}

for (const type of Object.keys(merchandisingSections)) {
  const page = merchPage(type);
  page.addEventListener("input", (event) => {
    if (!event.target.matches("input[type=search], [data-merch-status]")) return;
    resetPagination(type);
    showMerchListMessage(type, "");
    renderMerchandising(type);
  });
  page.addEventListener("click", (event) => {
    const action = event.target.closest("[data-merch-action]")?.dataset.merchAction;
    if (!action || !canUseMerchandising(type)) return;
    if (action === "new") return openMerchEditor(type);
    const record = merchRecord(type, event.target.closest("[data-record-id]")?.dataset.recordId);
    if (!record) return;
    if (action === "edit") openMerchEditor(type, record);
    if (action === "preview") openMerchPreview(record);
    if (["activate", "deactivate"].includes(action) && canUseMerchandising(type, "publish")) confirmMerchStatus(record, action);
  });
}

for (const dialog of [merchEditor, merchPicker, merchPreview]) {
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-close-merch]")) dialog.close();
  });
}

merchForm.addEventListener("input", (event) => {
  if (!merchDraft.editable) return;
  const { record } = merchDraft;
  const input = event.target;
  const field = input.dataset.itemField;
  if (field) {
    const item = record.items[Number(input.closest("[data-merch-item]").dataset.index)];
    if (field === "specs") {
      item.specs = input.checked ? [...item.specs, input.value] : item.specs.filter((code) => code !== input.value);
    } else item[field] = input.value;
  } else if (input.name) {
    record[input.name] = input.value;
    if (input.name === "saleType") document.querySelector("#merchDeliveryField").hidden = input.value !== "预售";
  }
  merchError.textContent = "";
  renderMerchIssues();
});

merchForm.addEventListener("change", (event) => {
  if (!merchDraft.editable || event.target.id !== "merch-image") return;
  const file = event.target.files?.[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 1_048_576) {
    merchError.textContent = "请选择 1 MB 以内的 JPG、PNG 或 WebP 图片。";
    event.target.value = "";
    return;
  }
  const draft = merchDraft;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    if (merchDraft !== draft || !merchEditor.open) return;
    draft.record.image = reader.result;
    renderMerchCover(draft.record);
  });
  reader.addEventListener("error", () => {
    if (merchDraft === draft) merchError.textContent = "读取图片失败，请重新选择。";
  });
  reader.readAsDataURL(file);
});

merchForm.addEventListener("click", (event) => {
  const button = event.target.closest("[data-merch-editor-action]");
  if (!button) return;
  const { record, editable } = merchDraft;
  const action = button.dataset.merchEditorAction;
  if (action === "preview") return openMerchPreview(record);
  if (!editable) return;
  if (action === "pick") return openMerchPicker(button.dataset.scope);
  if (action === "clear-image") {
    record.image = "";
    document.querySelector("#merch-image").value = "";
    return renderMerchCover(record);
  }
  const row = button.closest("[data-merch-item]");
  const items = record[row.dataset.merchItem];
  const index = Number(row.dataset.index);
  if (action === "remove") items.splice(index, 1);
  else {
    const newIndex = index + (action === "up" ? -1 : 1);
    [items[index], items[newIndex]] = [items[newIndex], items[index]];
  }
  merchError.textContent = "";
  renderMerchItems();
});

merchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const { record, editable } = merchDraft;
  if (!editable || !canUseMerchandising(record.type, "edit")) return;
  const intent = event.submitter?.value;
  if (!intent) return;
  const message = saveMerchRecord({ ...record, name: record.name.trim(), details: record.details?.trim() }, intent);
  if (message) merchError.textContent = message;
  else merchEditor.close();
});

merchPickerSearch.addEventListener("input", () => {
  merchSelection.page = 1;
  renderMerchPicker();
});
merchPicker.querySelector("tbody").addEventListener("change", (event) => {
  const { checked, value } = event.target;
  if (checked) merchSelection.selected.add(value);
  else merchSelection.selected.delete(value);
  updateMerchPickerCount();
});
merchPicker.addEventListener("click", (event) => {
  const button = event.target.closest("[data-merch-picker-page]");
  if (!button) return;
  merchSelection.page += Number(button.dataset.merchPickerPage);
  renderMerchPicker();
});
document.querySelector("#merchPickerAdd").addEventListener("click", addMerchPickedProducts);

merchConfirm.addEventListener("close", () => {
  if (merchConfirm.returnValue !== "confirm" || !merchPendingChange) return;
  const { record, intent } = merchPendingChange;
  merchPendingChange = null;
  const message = saveMerchRecord(record, intent);
  if (message && canUseMerchandising(record.type)) showMerchListMessage(record.type, message, true);
});

window.addEventListener("storage", (event) => {
  if (event.key !== merchandisingStorageKey) return;
  for (const type of Object.keys(merchandisingSections)) {
    if (!merchPage(type).classList.contains("hidden")) renderMerchandising(type);
  }
});
