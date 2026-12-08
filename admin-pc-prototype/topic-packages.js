const { updateTopicAccess, renderTopicPackages, renderTopicProducts } = (() => {
  const page = document.querySelector("#topicPackagesPage");
  const editor = document.querySelector("#topicEditor");
  const body = document.querySelector("#topicEditorBody");
  const error = document.querySelector("#topicError");
  const next = document.querySelector("#topicNext");
  const back = document.querySelector("#topicBack");
  const saveDraft = document.querySelector("#topicSaveDraft");
  const picker = document.querySelector("#topicPicker");
  const productSearch = document.querySelector("#topicProductSearch");
  const productCategory = document.querySelector("#topicProductCategory");
  const addProducts = document.querySelector("#topicAddProducts");
  const preview = document.querySelector("#topicPreview");
  const urlField = document.querySelector("#topicUrl");
  const linkStatus = document.querySelector("#topicLinkStatus");
  const stopDialog = document.querySelector("#topicStopDialog");
  const listMessage = document.querySelector("#topicListMessage");
  const filters = ["#topicSearch", "#topicTypeFilter", "#topicStatusFilter"].map((id) => document.querySelector(id));
  const statusLabels = { draft: "草稿", published: "已发布", stopped: "已停用" };
  const typeLabels = { 学校: "学校入学", 企业: "企业补购" };
  const displayGroups = ["校服", "运动服", "鞋袜", "书包", "帽子", "配件", "工衣"];
  const allowed = (action = "view") => canUseMerchandising("topicPackages", action);
  let draft;
  let editingVersion;
  let step;
  let pendingStop;
  const chosenProducts = new Set();

  function sampleTopics() {
    const storeId = StoreDiscounts.demoStoreId;
    const item = (productId, group, quantity = 1, audience = "all", required = false) =>
      ({ productId, group, quantity, audience, required });
    const school = {
      id: "school-sjs-intake", storeId, type: "学校", unitId: "unit-sjs", status: "published",
      name: "圣若瑟新生入学选购", description: "请先查看男生或女生清单，再按所需尺码和数量选购。",
      updatedAt: "2026-12-08T03:00:00Z",
      items: [
        item("spu-sjs-shirt", "校服", 3, "all", true),
        item("spu-sjs-shorts", "校服", 2, "male", true),
        item("spu-topic-sjs-skirt", "校服", 2, "female", true),
        item("spu-topic-sjs-pe", "运动服", 2, "all", true),
        item("spu-topic-sjs-shoes", "鞋袜", 1, "all", true),
        item("spu-uniform-socks", "鞋袜", 3),
        item("spu-topic-sjs-bag", "书包"),
        item("spu-topic-sjs-hat", "帽子"),
      ],
    };
    const enterprise = {
      id: "enterprise-boc-uniform", storeId, type: "企业", unitId: "unit-boc", status: "draft",
      name: "中银员工工衣补购", description: "请按需要选择款式、尺码和数量。",
      updatedAt: "2026-12-08T02:30:00Z",
      items: [
        item("spu-topic-boc-shirt-m", "工衣", 1, "male"),
        item("spu-topic-boc-shirt-f", "工衣", 1, "female"),
        item("spu-topic-boc-trousers", "工衣"),
      ],
    };
    school.publishedPreview = previewData(school);
    return [school, enterprise];
  }

  function records() {
    try {
      return TopicPackagePreview.read();
    } catch {
      showMessage("当前浏览器无法读取专题数据。", true);
      return [];
    }
  }

  function findTopic(id) {
    return records().find((record) => record.id === id && record.storeId === currentStoreId);
  }

  function showMessage(message, isError = false) {
    listMessage.textContent = message;
    listMessage.hidden = !message;
    listMessage.classList.toggle("topic-message-error", isError);
  }

  function updateTopicAccess() {
    const visible = allowed();
    document.querySelector('[data-page="topicPackages"]').hidden = !visible;
    if (!page.classList.contains("hidden")) {
      showMessage("");
      if (visible) renderTopicPackages();
      else navigateToPage("dashboard");
    }
    return visible;
  }

  function renderTopicPackages() {
    if (!allowed()) return;
    const [search, type, status] = filters.map((field) => field.value.trim());
    const matches = records().filter((record) => record.storeId === currentStoreId &&
      (!type || record.type === type) && (!status || record.status === status) &&
      (record.name + " " + getUnitName(record.unitId)).toLowerCase().includes(search.toLowerCase()));
    matches.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    const result = getPageSlice(matches, "topicPackages");
    document.querySelector("#topicNew").hidden = !allowed("edit");

    document.querySelector("#topicRows").innerHTML = result.rows.map((record) => {
      const published = record.status === "published";
      const required = record.items.filter((item) => item.required).length;
      const edit = allowed("edit") && (!published || allowed("publish"))
        ? '<button type="button" class="text-btn" data-topic-action="edit">编辑</button>' : "";
      const stop = published && allowed("publish")
        ? '<button type="button" class="text-btn" data-topic-action="stop">停用</button>' : "";
      const link = published ? '<button type="button" class="text-btn" data-topic-action="link">专题链接</button>' : "";
      return '<tr data-topic-id="' + escapeHtml(record.id) + '">' +
        '<td><strong>' + escapeHtml(record.name) + '</strong><small>' + typeLabels[record.type] + '</small></td>' +
        '<td>' + escapeHtml(record.unitId ? getUnitName(record.unitId) : "待绑定") + '</td>' +
        '<td>' + record.items.length + ' 款商品' + (record.type === "学校" ? '<small>' + required + ' 款入学必备</small>' : '') + '</td>' +
        '<td><span class="badge ' + (published ? "up" : record.status === "stopped" ? "down" : "") + '">' + statusLabels[record.status] + '</span></td>' +
        '<td>' + escapeHtml(merchUpdated(record)) + '</td>' +
        '<td><div class="row-actions"><button type="button" class="text-btn" data-topic-action="preview">预览</button>' + edit + link + stop + '</div></td></tr>';
    }).join("") || '<tr><td colspan="6" class="topic-empty">' + (search || type || status ? "没有符合筛选条件的专题。" : "本店暂无专题套餐。") + '</td></tr>';
    renderPagination("topicPackages", result.total, result.totalPages);
  }

  function topicOptions(entries, selected) {
    return entries.map(([value, label]) =>
      '<option value="' + escapeHtml(value) + '"' + (value === selected ? " selected" : "") + '>' + escapeHtml(label) + '</option>').join("");
  }

  function previewData(record) {
    const catalog = new Map(products.filter((product) =>
      (product.storeId || StoreDiscounts.demoStoreId) === record.storeId).map((product) => [product.id, product]));
    return {
      name: record.name, type: record.type, description: record.description,
      unitName: units.find((unit) => unit.id === record.unitId)?.name,
      items: record.items.map((item) => {
        const product = catalog.get(item.productId);
        return {
          ...item, group: item.group || "其他商品", name: product?.name || "商品不可用", image: product?.thumb,
          price: product ? merchRange(product) : "—",
          specs: product?.skus.filter((sku) => sku.saleable).map((sku) => sku.spec) || [],
        };
      }),
    };
  }

  function openPreview(record, showLink = false) {
    TopicPackagePreview.render(document.querySelector("#topicPreviewBody"),
      showLink ? record.publishedPreview : previewData(record));
    document.querySelector("#topicPreviewLink").hidden = !showLink;
    if (showLink) {
      const url = new URL("./topic-preview.html", location.href);
      url.searchParams.set("id", record.id);
      urlField.value = url.href;
      document.querySelector("#topicOpenLink").href = url.href;
      linkStatus.textContent = "原型链接使用当前浏览器的演示数据。";
    }
    preview.showModal();
  }

  function openEditor(record) {
    if (!allowed("edit") || (record?.status === "published" && !allowed("publish"))) return;
    draft = record ? structuredClone(record) : {
      id: crypto.randomUUID(), storeId: currentStoreId, type: "学校", status: "draft",
      name: "", description: "", unitId: "", items: [],
    };
    editingVersion = record?.updatedAt;
    step = 1;
    document.querySelector("#topicEditorTitle").textContent = record ? "编辑专题" : "新建专题";
    renderEditor();
    editor.showModal();
  }

  function infoFields() {
    return '<div class="form-grid topic-form-grid">' +
      '<label><span>专题名称</span><input name="name" maxlength="60" required value="' + escapeHtml(draft.name) + '" placeholder="例如 圣若瑟新生入学选购" /></label>' +
      '<label><span>专题类型</span><select name="type">' + topicOptions(Object.entries(typeLabels), draft.type) + '</select></label>' +
      '<label class="topic-field-wide"><span>选购说明（选填）</span><textarea name="description" maxlength="300" rows="3" placeholder="填写选购、尺码或交付说明">' + escapeHtml(draft.description) + '</textarea></label></div>';
  }

  function configuredProducts() {
    const school = draft.type === "学校";
    const audiences = school ? { all: "通用", male: "男生清单", female: "女生清单" } : TopicPackagePreview.audiences;
    const rows = draft.items.map((item, index) => {
      const product = merchProduct(item.productId);
      const field = (name) => 'data-topic-field="' + name + '"';
      return '<tr data-topic-item="' + index + '"><td>' + merchItemLabel(product, item.productId) + '</td>' +
        '<td><input ' + field("group") + ' aria-label="商品分组" list="topicGroupOptions" maxlength="20" value="' + escapeHtml(item.group) + '" /></td>' +
        '<td><select ' + field("audience") + ' aria-label="适用清单">' + topicOptions(Object.entries(audiences), item.audience) + '</select></td>' +
        '<td><input ' + field("quantity") + ' aria-label="建议数量" type="number" min="1" step="1" value="' + escapeHtml(item.quantity) + '" /></td>' +
        (school ? '<td><input type="checkbox" ' + field("required") + ' aria-label="入学必备"' + (item.required ? " checked" : "") + ' /></td>' : '') +
        '<td><button class="text-btn" type="button" data-topic-editor-action="remove" aria-label="移除 ' + escapeHtml(product?.name || item.productId) + '">移除</button></td></tr>';
    }).join("");
    return '<div class="topic-section-head"><div><h4>选购商品（' + draft.items.length + ' 款）</h4><p class="form-hint">' +
      (school ? "通用商品会出现在男生、女生两份清单。漏选入学必备商品时，家长可确认后继续结算。" : "员工可按需勾选商品并调整购买数量。") +
      '</p></div><button class="ghost-btn" type="button" data-topic-editor-action="pick">添加商品</button></div>' +
      '<datalist id="topicGroupOptions">' + displayGroups.map((name) => '<option value="' + name + '"></option>').join("") + '</datalist>' +
      '<div class="table-wrap"><table class="topic-config-table"><thead><tr><th scope="col">商品</th><th scope="col">展示分组</th><th scope="col">适用清单</th><th scope="col">建议数量</th>' +
      (school ? '<th scope="col">入学必备</th>' : '') + '<th scope="col">操作</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="' + (school ? 6 : 5) + '" class="topic-empty">请选择本店商品，再设置分组和建议数量。</td></tr>') +
      '</tbody></table></div>';
  }

  function releaseFields() {
    const unitOptions = units.filter((unit) => unit.type === draft.type).map((unit) => [unit.id, unit.name]);
    const requiredCount = draft.items.filter((item) => item.required).length;
    return '<div class="form-grid topic-form-grid"><label><span>关联' + draft.type + '</span><select name="unitId" required>' +
      topicOptions([["", "请选择" + draft.type], ...unitOptions], draft.unitId) + '</select></label></div>' +
      '<div class="topic-review"><dl><div><dt>专题名称</dt><dd>' + escapeHtml(draft.name) + '</dd></div>' +
      '<div><dt>选购商品</dt><dd>' + draft.items.length + ' 款' +
      (draft.type === "学校" ? '，其中 ' + requiredCount + ' 款入学必备' : '') +
      '</dd></div></dl><button class="ghost-btn" type="button" data-topic-editor-action="preview">预览专题页</button></div>' +
      '<p class="form-hint">发布后生成专题页链接。</p>';
  }

  function renderEditor({ focus = true } = {}) {
    body.innerHTML = [infoFields, configuredProducts, releaseFields][step - 1]();
    document.querySelectorAll("#topicSteps li").forEach((item, index) => {
      item.toggleAttribute("data-complete", index + 1 < step);
      if (index + 1 === step) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
    back.hidden = step === 1;
    saveDraft.hidden = draft.status === "published";
    next.hidden = step === 3 && !allowed("publish");
    const publishLabel = draft.status === "published" ? "保存并发布" : "发布并生成链接";
    next.textContent = ["下一步", "完成商品添加", publishLabel][step - 1];
    error.textContent = "";
    if (focus) body.querySelector("input, select, button")?.focus();
  }

  function validationMessage(level) {
    if (!draft.name.trim()) return "请输入专题名称。";
    if (level < 2) return "";
    if (!draft.items.length) return "请至少添加一款商品。";
    for (const item of draft.items) {
      const product = merchProduct(item.productId);
      if (!isMerchSaleable(product)) return (product?.name || item.productId) + " 当前不可售，请移除后再发布。";
      if (!item.group.trim() || !validMerchQuantity(String(item.quantity))) {
        return product.name + " 需要填写展示分组和正整数建议数量。";
      }
    }
    if (level >= 3 && !units.some((unit) => unit.id === draft.unitId && unit.type === draft.type)) return "请选择关联" + draft.type + "。";
    return "";
  }

  function persistRecord(record, version) {
    try {
      const current = TopicPackagePreview.read();
      const previous = current.find((item) => item.id === record.id && item.storeId === record.storeId);
      if (previous?.updatedAt !== version) return "专题在其他操作中已更新，请重新打开后再试。";
      TopicPackagePreview.write([record, ...current.filter((item) => item !== previous)]);
      return "";
    } catch {
      return "无法保存专题，请检查当前浏览器是否允许本地存储。";
    }
  }

  function saveTopic(publish) {
    if (draft.storeId !== currentStoreId || !allowed("edit") ||
      (publish ? !allowed("publish") : draft.status === "published")) return;
    const problem = validationMessage(publish ? 3 : 1);
    if (problem) {
      error.textContent = problem;
      return;
    }
    const record = {
      ...draft, name: draft.name.trim(), description: draft.description.trim(),
      status: publish ? "published" : draft.status, updatedAt: new Date().toISOString(),
      items: draft.items.map((item) => ({
        ...item, group: item.group.trim(), required: draft.type === "学校" && item.required,
        quantity: publish ? Number(item.quantity) : item.quantity,
      })),
    };
    if (publish) record.publishedPreview = previewData(record);
    error.textContent = persistRecord(record, editingVersion);
    if (error.textContent) return;
    editor.close();
    if (publish) showMessage("专题已发布，链接已生成。");
    else showMessage(record.status === "stopped" ? "已保存，专题仍处于停用状态。" : "专题已保存为草稿。");
    renderTopicPackages();
    if (publish) openPreview(record, true);
  }

  function defaultGroup(product) {
    if (draft.type === "企业") return "工衣";
    const label = product.name;
    if (/书包/.test(label)) return "书包";
    if (/帽/.test(label)) return "帽子";
    if (/鞋|袜/.test(label)) return "鞋袜";
    if (/运动|体育/.test(label)) return "运动服";
    if (product.categoryId === "cat-school-accessories") return "配件";
    return "校服";
  }

  function openPicker() {
    chosenProducts.clear();
    productSearch.value = "";
    const categoryIds = new Set(storeMerchProducts().filter(isMerchSaleable).map((product) => product.categoryId));
    productCategory.innerHTML = topicOptions([["", "全部类目"],
      ...[...categoryIds].map((id) => [id, getCategoryPath(id)])], "");
    resetPagination("topicProducts");
    renderTopicProducts();
    picker.showModal();
  }

  function renderTopicProducts() {
    const query = productSearch.value.trim().toLowerCase();
    const configured = new Set(draft.items.map((item) => item.productId));
    const matches = storeMerchProducts().filter((product) => isMerchSaleable(product) &&
      (!productCategory.value || product.categoryId === productCategory.value) &&
      [product.name, product.spuCode, ...product.skus.map((sku) => sku.code)].some((value) => value?.toLowerCase().includes(query)));
    const result = getPageSlice(matches, "topicProducts");
    document.querySelector("#topicProductRows").innerHTML = result.rows.map((product) => {
      const added = configured.has(product.id);
      return '<tr><td><input type="checkbox" value="' + escapeHtml(product.id) + '" aria-label="选择 ' +
        escapeHtml(product.name) + '"' + (added || chosenProducts.has(product.id) ? " checked" : "") + (added ? " disabled" : "") + ' /></td>' +
        '<td>' + merchItemLabel(product, product.id) + (added ? '<small>已在专题内</small>' : '') + '</td>' +
        '<td>' + escapeHtml(getCategoryPath(product.categoryId)) + '</td><td>' + product.skus.length + ' 个</td><td>' +
        merchRange(product) + '</td></tr>';
    }).join("") || '<tr><td colspan="5" class="topic-empty">没有符合条件的可售商品。</td></tr>';
    renderPagination("topicProducts", result.total, result.totalPages);
    updatePickedCount();
  }

  function updatePickedCount() {
    document.querySelector("#topicPickedCount").textContent = "已选 " + chosenProducts.size + " 款商品";
    addProducts.disabled = !chosenProducts.size;
  }

  function addChosenProducts() {
    const configured = new Set(draft.items.map((item) => item.productId));
    for (const productId of chosenProducts) {
      const product = merchProduct(productId);
      if (!isMerchSaleable(product) || configured.has(productId)) continue;
      draft.items.push({ productId, group: defaultGroup(product), quantity: 1, audience: "all", required: false });
    }
    picker.close();
    renderEditor({ focus: false });
    body.querySelector('[data-topic-editor-action="pick"]')?.focus();
  }

  for (const button of document.querySelectorAll("[data-topic-close]")) {
    button.addEventListener("click", () => button.closest("dialog").close());
  }
  for (const field of filters) {
    field.addEventListener("input", () => {
      showMessage("");
      resetPagination("topicPackages");
      renderTopicPackages();
    });
  }
  document.querySelector("#topicNew").addEventListener("click", () => openEditor());
  document.querySelector("#topicRows").addEventListener("click", (event) => {
    const action = event.target.closest("[data-topic-action]")?.dataset.topicAction;
    if (!action || !allowed()) return;
    const record = findTopic(event.target.closest("tr").dataset.topicId);
    if (!record) return;
    if (action === "edit") openEditor(record);
    if (action === "preview") openPreview(record, record.status === "published");
    if (action === "link" && record.status === "published") openPreview(record, true);
    if (action === "stop" && allowed("publish") && record.status === "published") {
      pendingStop = record;
      stopDialog.returnValue = "";
      document.querySelector("#topicStopMessage").textContent = "停用「" + record.name + "」后，客户将无法打开原专题链接。";
      stopDialog.showModal();
    }
  });
  stopDialog.addEventListener("close", () => {
    const record = pendingStop;
    if (stopDialog.returnValue !== "confirm" || record?.storeId !== currentStoreId || !allowed("publish")) return;
    const problem = persistRecord({ ...record, status: "stopped", updatedAt: new Date().toISOString() }, record.updatedAt);
    showMessage(problem || "专题已停用。", Boolean(problem));
    renderTopicPackages();
  });

  body.addEventListener("input", (event) => {
    error.textContent = "";
    const input = event.target;
    if (["name", "description", "unitId"].includes(input.name)) draft[input.name] = input.value;
    const field = input.dataset.topicField;
    if (!field) return;
    const item = draft.items[Number(input.closest("tr").dataset.topicItem)];
    item[field] = field === "required" ? input.checked : input.value;
  });
  body.addEventListener("change", (event) => {
    if (event.target.name !== "type") return;
    draft.type = event.target.value;
    draft.unitId = "";
    if (draft.type === "企业") draft.items.forEach((item) => { item.required = false; });
  });
  body.addEventListener("click", (event) => {
    const action = event.target.closest("[data-topic-editor-action]")?.dataset.topicEditorAction;
    if (action === "pick") openPicker();
    if (action === "preview") openPreview(draft);
    if (action === "remove") {
      draft.items.splice(Number(event.target.closest("tr").dataset.topicItem), 1);
      renderEditor();
    }
  });
  document.querySelector("#topicForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (step === 3) {
      saveTopic(true);
      return;
    }
    const problem = validationMessage(step);
    if (problem) {
      error.textContent = problem;
      return;
    }
    step += 1;
    renderEditor();
  });
  back.addEventListener("click", () => {
    step -= 1;
    renderEditor();
  });
  saveDraft.addEventListener("click", () => saveTopic(false));

  for (const input of [productSearch, productCategory]) {
    input.addEventListener("input", () => {
      resetPagination("topicProducts");
      renderTopicProducts();
    });
  }
  document.querySelector("#topicProductRows").addEventListener("change", (event) => {
    const checkbox = event.target;
    if (checkbox.checked) chosenProducts.add(checkbox.value);
    else chosenProducts.delete(checkbox.value);
    updatePickedCount();
  });
  addProducts.addEventListener("click", addChosenProducts);
  document.querySelector("#topicCopyLink").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(urlField.value);
      linkStatus.textContent = "已复制链接。";
    } catch {
      urlField.select();
      linkStatus.textContent = "链接已选中，可手动复制。";
    }
  });

  try {
    TopicPackagePreview.initialize(sampleTopics);
  } catch {
    // The list and save controls report storage errors when used.
  }

  return { updateTopicAccess, renderTopicPackages, renderTopicProducts };
})();
