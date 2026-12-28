class C { a = 1; f = (): number => this.a; }
export const g = new C().f;
