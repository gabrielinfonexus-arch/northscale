/* Chart Notes: per account and date. Shown as markers on the charts; the AI reads them too. */
const NOTE_CATS = [
  ["oferta", "Oferta", "var(--s1)"], ["criativo", "Criativo novo", "var(--s2)"], ["orcamento", "Orçamento", "var(--s3)"], ["promocao", "Promoção", "var(--s4)"],
  ["tracking", "Tracking", "light-dark(#ee7fac,#e24d8b)"], ["site", "Site", "light-dark(#008a17,#0aac23)"], ["sazonal", "Sazonalidade", "light-dark(#6a4ce2,#9887ef)"], ["outro", "Outro", "var(--muted)"],
];
const catOf = (k) => NOTE_CATS.find((c) => c[0] === k) || NOTE_CATS[7];
ST.notes = [];
NS.notesFor = (accId) => ST.notes.filter((n) => n.acc === accId).map((n) => ({ ...n, color: catOf(n.cat)[2] }));

function noteForm(n, onSave) {
  const accOpts = ST.accounts.map((a) => h`<option value="${a.id}" ${n.acc === a.id ? "selected" : ""}>${accLabel(a)}</option>`);
  const box = openModal(h`${mhead(n.id ? "Editar nota" : "Nova Chart Note")}<form class="mbody form" id="nf">
    <div class="fgrid"><div class="fld"><label for="nf-acc">Conta</label><select class="sel" id="nf-acc">${accOpts}</select></div>
      <div class="fld"><label for="nf-date">Data</label><input class="inp" type="date" id="nf-date" value="${n.date || ""}" required></div>
      <div class="fld"><label for="nf-cat">Categoria</label><select class="sel" id="nf-cat">${NOTE_CATS.map(([k, l]) => h`<option value="${k}" ${n.cat === k ? "selected" : ""}>${l}</option>`)}</select></div></div>
    <div class="fld"><label for="nf-title">Título</label><input class="inp" id="nf-title" value="${n.title || ""}" required maxlength="120" autofocus></div>
    <div class="fld"><label for="nf-desc">Descrição</label><textarea class="inp" id="nf-desc" maxlength="2000">${n.desc || ""}</textarea></div>
    <div class="row"><button class="btn pri" type="submit">Salvar nota</button>${n.id ? h`<button class="btn danger" type="button" id="nf-del">Apagar</button>` : ""}<span class="note" id="nf-msg"></span></div></form>`);
  box.querySelector("#nf").onsubmit = async (e) => {
    e.preventDefault();
    const body = { acc: $("#nf-acc").value, date: $("#nf-date").value, cat: $("#nf-cat").value, title: $("#nf-title").value.trim(), desc: $("#nf-desc").value.trim(), at: n.at || Date.now(), updatedAt: Date.now(), by: DB.uid || null };
    if (!body.acc || !body.date || !body.title) { $("#nf-msg").textContent = "Preencha conta, data e título."; return; }
    const id = n.id || "n" + Date.now().toString(36) + rid(4);
    const ok = await DB.write("notes", id, body);
    if (!ok) { $("#nf-msg").textContent = "Não deu para salvar. Confira o login do Claude."; return; }
    closeModal();
    toast("Nota salva.");
    onSave && onSave();
  };
  const del = box.querySelector("#nf-del");
  del && (del.onclick = async () => {
    if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "Clique de novo para apagar"; return; }
    await DB.remove("notes", n.id);
    closeModal();
    toast("Nota apagada.");
  });
}
NS.newNote = (accId, date) => noteForm({ acc: accId, date, cat: "outro" });
NS.openNote = (id) => { const n = ST.notes.find((x) => x.id === id); if (n) noteForm(n); };

view("chart-notes", {
  title: "Chart Notes",
  ctrls: ["acc", "accAll"],
  render(el) {
    const accId = ST.ui.accId;
    const list = ST.notes.filter((n) => !accId || n.acc === accId).sort(by((n) => n.date, -1));
    setHTML(el, h`<p class="lead-line">Notas por conta e data: oferta, criativo novo, orçamento, promoção, tracking, site, sazonalidade. Elas aparecem como marcadores nos gráficos do detalhe da conta (clique num dia do gráfico para criar) e a IA lê.</p>
      <div class="row"><button class="btn pri" type="button" id="cn-new">${icon("plus")}Nova nota</button><span class="legend">${NOTE_CATS.map(([, l, c]) => h`<span><i class="box" style="background:${raw(c)}"></i>${l}</span>`)}</span></div>
      ${list.length ? h`<div class="card"><div class="scroll"><table class="tbl"><thead><tr><th>Data</th><th class="lft">Conta</th><th class="lft">Categoria</th><th class="lft">Nota</th><th></th></tr></thead><tbody>${list.map((n) => h`<tr><td class="lft nowrap">${fmtDLong(n.date)}</td><td class="lft">${ST.byId[n.acc] ? accLabel(ST.byId[n.acc]) : "-"}</td><td class="lft"><span class="row" style="gap:6px"><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${raw(catOf(n.cat)[2])}"></i>${catOf(n.cat)[1]}</span></td><td class="lft"><b>${n.title}</b>${n.desc ? h`<div class="small muted" style="white-space:pre-wrap">${n.desc}</div>` : ""}</td><td><button class="btn sm" type="button" data-edit="${n.id}">Editar</button></td></tr>`)}</tbody></table></div></div>` : h`<div class="card"><div class="empty"><h3>Nenhuma nota ainda</h3><p>Crie a primeira com o botão Nova nota ou clicando num dia do gráfico de uma conta.</p></div></div>`}`);
    $("#cn-new").onclick = () => NS.newNote(accId || (ST.accounts[0] && ST.accounts[0].id), localYmd());
    el.onclick = (e) => { const b = e.target.closest("[data-edit]"); if (b) NS.openNote(b.dataset.edit); };
  },
});
bus.on("notes", () => {
  if (currentKey === "chart-notes" && !NS.modalOpen) VIEWS["chart-notes"].render($("#view"));
  if (currentKey === "conta" && !NS.modalOpen) VIEWS.conta.sections();
});
bus.on("acc-pick", () => { if (currentKey === "chart-notes") VIEWS["chart-notes"].render($("#view")); });
