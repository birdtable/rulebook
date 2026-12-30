class FakeStore {
  rows = new Map();
  name(id: string) { return this.rows.get(id); }
  all() { return { items: this.rows }; }
}
