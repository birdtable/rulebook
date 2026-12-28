// The differences the walked release's change notes announce, by name. Each
// entry takes the announced part out of an answer of either build; whatever
// else differs is red. No entry, no allowance.
export const announced = [
  // { name: "...", rows: (row) => true for a finding or row the note announces },
];

// plain returns a check's body without the announced rows, and says each it took.
export const plain = (body, who) => {
  const out = { ...body };
  for (const field of ["findings", "exempt", "not_checked", "not_judged", "suppressed"]) {
    if (!Array.isArray(out[field])) continue;
    out[field] = out[field].filter((row) => {
      const by = announced.find((entry) => entry.rows(row));
      if (by) console.log(`ANNOUNCED ${by.name} | ${who} | ${field}: ${JSON.stringify(row)}`);
      return !by;
    });
  }
  return out;
};

// Not walked here: that a project gets the options of the rules it follows
// alone. No entry that rules of two parts share holds differing options in
// rulebook 7.0.0, so no project on it can show that; its own tests hold it.
