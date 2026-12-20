/* Clients: NorthScale clients and their Meta accounts (type, domain, result event, currency, order...). */
view("clients", {
  title: "Clients",
  ctrls: [],
  render(el) {
    const clients = (ST.clients || []).slice().sort(by((c) => c.order ?? 99));
    const all = ST.allAccounts || [];
    const names = uniq([...clients.map((c) => c.short || c.name), ...all.map((a) => a.client || "Sem cliente")]);
    setHTML(el, h`
      <p class="lead-line">Clientes da NorthScale e as contas de cada um. Contas inativas saem da Visão Geral, mas ficam guardadas.</p>
      <div class="row"><button class="btn pri" type="button" id="cl-add">${icon("plus")}Adicionar conta do Meta</button><button class="btn" type="button" id="cl-newc">Novo cliente</button><span class="spacer"></span><span class="note">Google Ads, Shopify, Other Revenue e Northbeam entram aqui quando forem conectados.</span></div>
      ${names.map((cn) => {
        const accs = all.filter((a) => (a.client || "Sem cliente") === cn).sort(by((a) => a.order ?? 999));
        const c = clients.find((x) => (x.short || x.name) === cn);
        return h`<section class="card"><div class="ch"><h2>${c ? c.name : cn}</h2><span class="chip">${accs.length} conta(s)</span></div><div class="cb scroll"><table class="tbl"><thead><tr><th>Conta</th><th class="lft">Tipo</th><th class="lft">Evento de resultado</th><th class="lft">Domínio</th><th class="lft">Moeda e fuso</th><th class="lft">Responsável</th><th>Ordem</th><th>Ativa</th><th></th></tr></thead><tbody>
          ${accs.map((a) => h`<tr><td class="lft"><b>${accLabel(a)}</b><div class="acc-sub"><span>${a.metaName || ""}</span><span>${a.id}</span></div>${a.notes ? h`<div class="small c-warn" style="max-width:320px">${a.notes}</div>` : ""}</td><td class="lft nowrap">${a.type === "ecommerce" ? "E-commerce" : "Lead gen"}${a.access === "ro" ? h`<br><span class="chip warn">Somente leitura</span>` : ""}</td><td class="lft small">${a.type === "ecommerce" ? "Compras omni (omni_purchase)" : a.resultEvent?.mode === "campaign_results" ? `${a.resultEvent.label || "Resultado"} (results por campanha: ${a.resultEvent.indicator || "todos"})` : "Leads (lead)"}</td><td class="lft">${a.domain || "-"}</td><td class="lft small">${a.currency || "USD"} · ${a.timezone || "fuso ainda não lido"}</td><td class="lft">${a.owner || "-"}</td><td>${a.order ?? "-"}</td><td>${a.active === false ? "não" : "sim"}</td><td><button class="btn sm" type="button" data-edit="${a.id}">Editar</button></td></tr>`)}
        </tbody></table></div></section>`;
      })}`);
    $("#cl-add").onclick = () => this.add();
    $("#cl-newc").onclick = () => this.newClient();
    el.onclick = (e) => { const b = e.target.closest("[data-edit]"); if (b) this.edit(ST.byId[b.dataset.edit]); };
  },
  edit(a) {
    const re = a.resultEvent || {};
    const clients = uniq([...(ST.clients || []).map((c) => c.short || c.name), ...(ST.allAccounts || []).map((x) => x.client).filter(Boolean)]);
    const box = openModal(h`${mhead("Editar conta: " + accLabel(a))}<form class="mbody form" id="ce">
      <div class="fgrid">
        <div class="fld"><label for="ce-disp">Nome de exibição</label><input class="inp" id="ce-disp" value="${a.display || ""}"></div>
        <div class="fld"><span class="lab">Nome no Meta</span><span>${a.metaName || "-"}</span><span class="hint">Lido do Meta, não muda aqui.</span></div>
        <div class="fld"><label for="ce-client">Cliente</label><select class="sel" id="ce-client">${clients.map((c) => h`<option ${a.client === c ? "selected" : ""}>${c}</option>`)}</select></div>
        <div class="fld"><label for="ce-type">Tipo</label><select class="sel" id="ce-type"><option value="leadgen" ${a.type !== "ecommerce" ? "selected" : ""}>Lead gen</option><option value="ecommerce" ${a.type === "ecommerce" ? "selected" : ""}>E-commerce</option></select></div>
        <div class="fld"><label for="ce-dom">Domínio</label><input class="inp" id="ce-dom" value="${a.domain || ""}" placeholder="exemplo.com"></div>
        <div class="fld"><label for="ce-cur">Moeda</label><input class="inp" id="ce-cur" value="${a.currency || "USD"}" maxlength="3"></div>
        <div class="fld"><label for="ce-owner">Responsável</label><input class="inp" id="ce-owner" value="${a.owner || ""}"></div>
        <div class="fld"><label for="ce-order">Ordem</label><input class="inp num" id="ce-order" inputmode="numeric" value="${a.order ?? ""}"></div>
        <div class="fld"><label for="ce-access">Modo de acesso</label><select class="sel" id="ce-access"><option value="rw" ${a.access !== "ro" ? "selected" : ""}>Leitura e escrita</option><option value="ro" ${a.access === "ro" ? "selected" : ""}>Somente leitura</option></select><span class="hint">Somente leitura: nada é criado, construído ou publicado nesta conta, nem pelo construtor.</span></div>
        <div class="fld"><label for="ce-origin">Origem da leitura</label><select class="sel" id="ce-origin"><option value="api" ${a.origin !== "csv" && a.origin !== "other" ? "selected" : ""}>Direta pela API (Meta via MCP)</option><option value="csv" ${a.origin === "csv" ? "selected" : ""}>CSV manual do Ads Manager</option><option value="other" ${a.origin === "other" ? "selected" : ""}>Outra rota</option></select></div>
        <div class="fld"><label for="ce-attr">Janela de atribuição esperada</label><select class="sel" id="ce-attr">${["1d_view_7d_click", "7d_click", "1d_click", "1d_view_1d_click", "1d_view_7d_click_1d_ev", "7d_view_7d_click", "1d_view_28d_click"].map((k) => h`<option value="${k}" ${(a.attrExpected || ST.settings.attrExpected) === k ? "selected" : ""}>${attrPt(k)}</option>`)}</select><span class="hint">O painel mostra a janela real de cada ad set e avisa quando ela é outra. O Meta aplica a janela do ad set às métricas.</span></div>
      </div>
      <fieldset class="stack" style="border:1px solid var(--line);border-radius:10px;padding:12px"><legend class="small"><b>Evento de resultado (lead gen)</b></legend>
        <label class="row small"><input type="radio" name="ce-mode" value="default" ${re.mode !== "campaign_results" ? "checked" : ""}> Leads (campo lead do Meta: site e formulários)</label>
        <label class="row small"><input type="radio" name="ce-mode" value="campaign_results" ${re.mode === "campaign_results" ? "checked" : ""}> Resultados por campanha, com o indicador abaixo</label>
        <div class="fgrid"><div class="fld"><label for="ce-ind">Indicador do Meta</label><input class="inp" id="ce-ind" value="${re.indicator || ""}" placeholder="conversions:submit_application_website"></div><div class="fld"><label for="ce-lab">Nome do resultado</label><input class="inp" id="ce-lab" value="${re.label || ""}" placeholder="Aplicações"></div></div>
        <div class="row"><button class="btn sm" type="button" id="ce-detect">Detectar pelo Meta (30 dias)</button><span class="note" id="ce-det"></span></div>
      </fieldset>
      <div class="fgrid"><label class="row small"><input type="checkbox" id="ce-hq" ${a.highQual ? "checked" : ""}> Conta de qualificação alta (CPL muito baixo vira alerta para checar o lead)</label><label class="row small"><input type="checkbox" id="ce-act" ${a.active !== false ? "checked" : ""}> Ativa na Visão Geral</label></div>
      <div class="fld"><label for="ce-notes">Observações</label><textarea class="inp" id="ce-notes">${a.notes || ""}</textarea></div>
      <div class="row"><button class="btn pri" type="submit">Salvar</button><span class="note" id="ce-msg"></span></div></form>`, { wide: true });
    box.querySelector("#ce-detect").onclick = async () => {
      const out = box.querySelector("#ce-det");
      if (readability(a).ok !== true) { out.textContent = "A conta não lê pelo Meta agora."; return; }
      out.textContent = "Lendo as campanhas...";
      try {
        const r = await meta.entities(a, { level: "campaign", date_preset: "last_30d", fields: ["id", "name", "amount_spent", "lead", "results", "cost_per_result"], filtering: [{ field: "amount_spent", operator: "GREATER_THAN", value: ["0"] }], limit: 50 }, { what: "detectar evento", pri: 1 });
        const leads = r.rows.reduce((s, x) => s + (x.leads || 0), 0);
        const ind = groupBy(r.rows.filter((x) => x.resultIndicator), (x) => x.resultIndicator);
        const lines = Object.entries(ind).map(([k, xs]) => `${k}: ${fmt.int(xs.reduce((s, x) => s + (x.results || 0), 0))} (${xs[0].metaCprType || "-"})`);
        out.textContent = `lead em 30 dias: ${fmt.int(leads)}. Resultados por campanha: ${lines.join(" · ") || "nenhum"}.`;
        const top = Object.entries(ind).sort((p, q) => q[1].reduce((s, x) => s + (x.results || 0), 0) - p[1].reduce((s, x) => s + (x.results || 0), 0))[0];
        if (!leads && top && !/lead/i.test(top[0])) { box.querySelector('[name=ce-mode][value=campaign_results]').checked = true; box.querySelector("#ce-ind").value = top[0]; if (!box.querySelector("#ce-lab").value) box.querySelector("#ce-lab").value = top[1][0].metaCprType || "Resultados"; }
      } catch (e) { out.textContent = e.message || "Não deu para ler."; }
    };
    box.querySelector("#ce").onsubmit = async (e) => {
      e.preventDefault();
      const mode = box.querySelector("[name=ce-mode]:checked").value;
      const body = {
        display: $("#ce-disp").value.trim() || a.metaName, client: $("#ce-client").value, type: $("#ce-type").value, domain: $("#ce-dom").value.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
        currency: ($("#ce-cur").value.trim() || "USD").toUpperCase(), owner: $("#ce-owner").value.trim() || null, order: Number($("#ce-order").value) || a.order || 999,
        highQual: $("#ce-hq").checked, active: $("#ce-act").checked, notes: $("#ce-notes").value.trim() || null,
        access: $("#ce-access").value === "ro" ? "ro" : "rw", origin: $("#ce-origin").value, attrExpected: $("#ce-attr").value,
        resultEvent: mode === "campaign_results" ? { mode, indicator: $("#ce-ind").value.trim() || null, label: $("#ce-lab").value.trim() || "Resultados", costLabel: "Custo por " + ($("#ce-lab").value.trim() || "resultado").toLowerCase().replace(/s$/, "") } : { mode: "default" },
      };
      const ok = await DB.write("accounts", a.id, body, "update");
      if (!ok) { $("#ce-msg").textContent = "Não deu para salvar."; return; }
      if ((a.resultEvent?.mode || "default") !== body.resultEvent.mode || (a.resultEvent?.indicator || null) !== body.resultEvent.indicator) { delete ST.series[a.id]; delete ST.today[a.id]; }
      closeModal();
      toast("Conta salva.");
      refreshExpired();
    };
  },
  add() {
    const have = new Set((ST.allAccounts || []).map((a) => a.id));
    const list = (ST.allMeta || []).filter((a) => !have.has(String(a.ad_account_id)));
    const clients = uniq([...(ST.clients || []).map((c) => c.short || c.name), ...(ST.allAccounts || []).map((x) => x.client).filter(Boolean)]);
    const box = openModal(h`${mhead("Adicionar conta do Meta")}<div class="mbody form">
      ${!ST.allMeta ? h`<p class="note">Lendo as contas do Meta... abra de novo em alguns segundos.</p>` : ""}
      <div class="fld"><label for="ad-q">Buscar</label><input class="inp" id="ad-q" type="search" placeholder="Nome ou id" autofocus></div>
      <div class="fld"><label for="ad-acc">Conta</label><select class="sel" id="ad-acc" size="8">${list.map((a) => h`<option value="${String(a.ad_account_id)}">${a.ad_account_name} · ${a.business_name || "-"} · ${a.currency}${a.is_ads_mcp_enabled === false ? " · MCP não liberado" : ""}</option>`)}</select></div>
      <div class="fgrid"><div class="fld"><label for="ad-client">Cliente</label><input class="inp" id="ad-client" list="ad-cl" value="${clients[0] || ""}"><datalist id="ad-cl">${clients.map((c) => h`<option value="${c}"></option>`)}</datalist></div>
        <div class="fld"><label for="ad-type">Tipo</label><select class="sel" id="ad-type"><option value="leadgen">Lead gen</option><option value="ecommerce">E-commerce</option></select></div>
        <div class="fld"><label for="ad-dom">Domínio</label><input class="inp" id="ad-dom" placeholder="exemplo.com"></div></div>
      <div class="row"><button class="btn pri" type="button" id="ad-go">Adicionar</button><span class="note" id="ad-msg"></span></div></div>`, { wide: true });
    const q = box.querySelector("#ad-q"), sel = box.querySelector("#ad-acc");
    q.oninput = () => { const v = q.value.toLowerCase(); for (const o of sel.options) o.hidden = !!v && !o.textContent.toLowerCase().includes(v) && !o.value.includes(v); };
    box.querySelector("#ad-go").onclick = async () => {
      const id = sel.value;
      const m = list.find((a) => String(a.ad_account_id) === id);
      if (!m) { box.querySelector("#ad-msg").textContent = "Escolha uma conta."; return; }
      const body = { display: m.ad_account_name, metaName: m.ad_account_name, client: box.querySelector("#ad-client").value.trim() || "Sem cliente", type: box.querySelector("#ad-type").value, domain: box.querySelector("#ad-dom").value.trim() || null, currency: m.currency || "USD", order: (ST.allAccounts || []).length + 1, active: true, targets: {}, targetsHistory: [], createdAt: Date.now(), addedBy: DB.uid || null };
      const ok = await DB.write("accounts", id, body);
      if (!ok) { box.querySelector("#ad-msg").textContent = "Não deu para salvar."; return; }
      closeModal();
      toast("Conta adicionada. Defina as metas em Targets.");
      refreshExpired();
    };
  },
  newClient() {
    const box = openModal(h`${mhead("Novo cliente")}<form class="mbody form" id="nc"><div class="fld"><label for="nc-name">Nome</label><input class="inp" id="nc-name" required autofocus></div><div class="fld"><label for="nc-short">Nome curto (usado nas contas)</label><input class="inp" id="nc-short"></div><div class="row"><button class="btn pri" type="submit">Criar</button></div></form>`);
    box.querySelector("#nc").onsubmit = async (e) => {
      e.preventDefault();
      const name = $("#nc-name").value.trim();
      if (!name) return;
      await DB.write("clients", slug(name), { name, short: $("#nc-short").value.trim() || name, order: (ST.clients || []).length + 1 });
      closeModal();
    };
  },
});
bus.on("clients", () => { if (currentKey === "clients" && !NS.modalOpen) VIEWS.clients.render($("#view")); });
