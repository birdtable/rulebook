vi.mock("#orders/prices");

it("adds the prices", () => {
  expect(total(["apple"])).toBe(2);
});
