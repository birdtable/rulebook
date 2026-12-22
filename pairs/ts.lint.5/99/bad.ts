class C { a = 1; f(): number { return this.a; } }
export const g = new C().f;
