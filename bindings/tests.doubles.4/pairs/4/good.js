class FakeStore {
  rows = new Map();
  name(id) { return this.rows.get(id); }
  all() { return { items: this.rows }; }
}
