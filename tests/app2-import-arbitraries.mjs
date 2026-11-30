// Shared fast-check arbitraries for the APP2 monthly import property tests.
import fc from 'fast-check';

const money = fc.oneof(fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 0, max: 5000 }).map((n) => `$${n.toLocaleString('en-US')}`), fc.constant(null));
const category = fc.oneof(fc.constantFrom('Rent', 'Groceries', 'Dining Out', 'Savings', 'Roth IRA', 'Clothing', 'Misc'), fc.string({ minLength: 1, maxLength: 30 }));
const month = fc.constantFrom('June', 'July', 'August', 'September', 'October', 'November', 'December', 'Q4', '');

export const workbookArb = fc.record({
  'Budget vs Actual': fc.array(fc.record({ Category: category, 'Budget ($)': money, 'Actual ($)': money }), { maxLength: 15 }),
  'Monthly Spending': fc.array(fc.record({ Month: month, 'Spending ($)': money }), { maxLength: 8 }),
  'Net Worth': fc.array(fc.record({ Month: month, 'Net Worth ($)': fc.oneof(money, fc.integer({ min: -50000, max: 0 })) }), { maxLength: 8 }),
  Accounts: fc.array(fc.record({ Account: fc.string({ maxLength: 20 }), 'Balance ($)': money }), { maxLength: 5 }),
  Debts: fc.array(fc.record({ Debt: fc.string({ maxLength: 20 }), 'Balance ($)': money, 'APR (%)': fc.oneof(fc.double({ min: 0, max: 40, noNaN: true }), fc.constant(null)) }), { maxLength: 5 }),
});

// ---- added in the Kiro audit ----

/** The documented amount rule (Requirement 2.9), written out independently of the code. */
export const MAX_AMOUNT = 1e12;
export function refAmount(pCell) {
  let n = null;
  if (typeof pCell === 'number') n = pCell;
  else if (typeof pCell === 'string') {
    const t = pCell.replace(/[,$%\s]/g, '');
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) n = Number(t);
  }
  return n !== null && Number.isFinite(n) && Math.abs(n) <= MAX_AMOUNT ? n : null;
}

/** Cells a spreadsheet can hold in a number column, with the limits and the look-alikes on purpose. */
export const oddAmount = fc.oneof(
  fc.integer({ min: -5000, max: 5000 }),
  fc.double({ min: -5000, max: 5000, noNaN: true }),
  fc.constantFrom(MAX_AMOUNT, -MAX_AMOUNT, MAX_AMOUNT + 1, -MAX_AMOUNT - 1, 1e300, -1e300, Number.MAX_VALUE, 0, -0, 0.4, 0.5, 0.49, -0.5),
  fc.constantFrom('$1,234', '12%', ' 7 ', '-300', '$-5', '1e3', '0x10', '0b11', '0o7', 'Infinity', '-Infinity', 'NaN', 'abc', '(5)', '1,2,3', '.5', '5.', '+4', '--4', '', '   ', '1e999', '1000000000000', '1000000000001'),
  fc.integer({ min: 0, max: 10 ** 9 }).map((n) => `$${n.toLocaleString('en-US')}`),
  fc.constantFrom(null, undefined, true, false),
);

/** Text with astral characters placed so a cut at 20, 40 or 60 characters lands inside one. */
export const astralText = fc.tuple(fc.integer({ min: 0, max: 85 }), fc.constantFrom('😀', '𝒳', '👨‍👩‍👧', '𠮷')).map(([k, e]) => 'x'.repeat(k) + e);
