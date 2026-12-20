/* db: everything that is client data lives in the viewer's PRIVATE subtree data/users/{id}/...
   One document per item (account, series of an account, lot, note...). Never seeds on load. */
const DB = (NS.DB = {
  db: null,
  uid: null,
  ok: false,
  readOnly: false,
  state: "starting", // starting | ready | none | signed-out
  inflight: new Map(), // path -> promise
  pending: new Map(), // path -> {data, mode}
  async init() {
    try {
      const [db, user] = await Promise.all([capUse("db"), capUse("user")]);
      NS.user = user;
      if (!db) { this.state = "none"; return false; }
      this.db = db;
      this.uid = user ? await user.id() : null;
      if (!this.uid) { this.state = "signed-out"; return false; }
      this.ok = true;
      this.state = "ready";
      return true;
    } catch (e) {
      console.error(e);
      this.state = "none";
      return false;
    }
  },
  base() { return `data/users/${this.uid}`; },
  col(name) { return this.db.collection(`${this.base()}/${name}/items`); },
  ref(name, id) { return this.db.doc(`${this.base()}/${name}/items/${id}`); },
  single(name) { return this.db.doc(`${this.base()}/${name}`); },
  async getAll(name) {
    if (!this.ok) return [];
    const snap = await this.col(name).get();
    return snap.docs.filter((d) => d.exists).map((d) => ({ id: d.id, ...d.data() }));
  },
  async get(name, id) {
    if (!this.ok) return null;
    const s = await (id ? this.ref(name, id) : this.single(name)).get();
    return s.exists ? { id: s.id, ...s.data() } : null;
  },
  // One write at a time per document; a burst keeps only the latest body.
  write(name, id, data, mode = "set") {
    if (!this.ok || this.readOnly) return Promise.resolve(false);
    // A read-only account (view access only, e.g. Kiaura) never gets a lot, a build or a publish: refused here,
    // in the data layer every screen and the AI go through, not only by hiding the button.
    if (name === "lots" && data && NS.isReadOnly && NS.isReadOnly(data.acc)) { console.warn("lote recusado: conta somente leitura", data.acc); return Promise.resolve(false); }
    const ref = id ? this.ref(name, id) : this.single(name);
    const path = ref.path;
    this.pending.set(path, { data, mode, ref });
    if (this.inflight.has(path)) return this.inflight.get(path);
    const run = (async () => {
      let ok = true;
      while (this.pending.has(path)) {
        const job = this.pending.get(path);
        this.pending.delete(path);
        const body = JSON.parse(JSON.stringify(job.data));
        try {
          if (job.mode === "update") await job.ref.update(body);
          else await job.ref.set(body);
        } catch (e) {
          ok = false;
          if (e && e.code === "invalid_argument" && job.mode === "update") {
            try { await job.ref.set(body); ok = true; continue; } catch (e2) { e = e2; }
          }
          console.error("db write failed", path, e);
          if (e && e.code === "quota_exceeded") NS.toast("O banco do painel está cheio. Apague notas ou lotes antigos.", "bad");
          else if (e && e.code === "revoked") this.ok = false;
        }
      }
      this.inflight.delete(path);
      return ok;
    })();
    this.inflight.set(path, run);
    return run;
  },
  remove(name, id) {
    if (!this.ok) return Promise.resolve(false);
    return this.ref(name, id).delete().then(() => true, (e) => (console.error(e), false));
  },
  // Subscribe once to a small collection (accounts, notes...).
  watch(name, cb) {
    if (!this.ok) return () => {};
    let timer = setTimeout(() => cb(null, { slow: true }), 10000);
    return this.col(name).onSnapshot(
      (snap) => {
        if (!snap.metadata.fromCache) clearTimeout(timer);
        cb(snap.docs.filter((d) => d.exists).map((d) => ({ id: d.id, ...d.data() })), { fromCache: snap.metadata.fromCache });
      },
      (e) => {
        clearTimeout(timer);
        console.error("db watch", name, e);
        cb(null, { error: e });
      },
    );
  },
});
