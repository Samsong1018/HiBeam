# Implementation Plan: Table Number Formats

## Code style note
Everything here is frontend code: normal camelCase and K&R braces, `h()` for DOM, no `innerHTML`. Pure logic stays in `table-format.js` and `model.js` so `tests/` can import it.

## Tasks

- [x] 1. The pure module
  - [x] 1.1 `Web/frontend/scripts/editor/table-format.js`: kinds and caps, `parseNumeric`, `formatNumeric`, `formatTableCell`, `formatLookup`, `normalizeColumnFormats`
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2, 4.1, 4.2, 4.3, 5.2_
  - [x] 1.2 Unit tests: each kind with fixed examples, negatives, zero, carry rounding, `fixed` with no grouping, huge values, locale parameter
    - _Requirements: 10.2_ · `tests/table-format.test.mjs`

- [x] 2. Registry and model
  - [x] 2.1 `columnFormats: []` in the table defaults in `widget-types.js`
    - _Requirements: 1.1_
  - [x] 2.2 `normalizeWidget` in `model.js` cleans `columnFormats` on tables and removes it from other types
    - _Requirements: 1.5, 1.7, 3.3_
  - [x] 2.3 Unit tests: a saved board with no `columnFormats` loads with `[]`, bad entries are dropped, other widget types lose the key
    - _Requirements: 1.5, 1.7, 3.3, 10.2_ · `tests/table-format.test.mjs`

- [x] 3. Rendering
  - [x] 3.1 `renderTable` and `cell` in `widget-render.js` use `formatLookup` and `formatTableCell`, add `is-num` to formatted cells and headers, and keep the raw value as the tooltip
    - _Requirements: 3.1, 3.2, 3.4, 4.3, 5.1, 7.1, 7.2, 9.1_
  - [x] 3.2 `.is-num` right-alignment with tabular figures in `style/style.css`, checked in light, dark and Kiroween
    - _Requirements: 7.4_

- [x] 4. Inspector
  - [x] 4.1 "Number format" group under "Columns" for numeric columns: kind, symbol, decimals, with labels and keyboard support
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

- [x] 5. Property tests (written by the `pbt-writer` agent from design.md)
  - [x]* 5.1 Property 1: unset is the identity
    - **Property 1** · **Validates: Requirements 3.1, 3.2** · `tests/table-format-p1-identity.test.mjs`
  - [x]* 5.2 Property 2: totality, and non-numeric values pass through
    - **Property 2** · **Validates: Requirements 4.1, 4.2** · `tests/table-format-p2-totality.test.mjs`
  - [x]* 5.3 Property 3: order is preserved
    - **Property 3** · **Validates: Requirements 5.1, 5.2** · `tests/table-format-p3-order.test.mjs`
  - [x]* 5.4 Property 4: faithful digits
    - **Property 4** · **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6** · `tests/table-format-p4-digits.test.mjs`
  - [x]* 5.5 Property 5: normalization is total, idempotent and bounded
    - **Property 5** · **Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6** · `tests/table-format-p5-normalize.test.mjs`

- [x] 6. APP2 turns it on
  - [x] 6.1 Add `columnFormats` to the Accounts and Debts widgets in `APP2/dashboard.template.json`
    - _Requirements: 8.2_
  - [x] 6.2 Test: the real template validates, loads through `normalizeDashboard`, keeps its formats, and `Web/` contains no APP2 names; APP1's template is unchanged
    - _Requirements: 8.1, 8.2, 8.3, 9.2, 10.3_ · `tests/table-format.test.mjs`
  - [x] 6.3 One line in `.kiro/steering/mcp.md`
    - _Requirements: 8.4_

- [x] 7. Checkpoint: `npm run check && npm test` pass, rebuild the power bundle if `tests/power-bundle.test.mjs` says it is stale
  - _Requirements: 10.4_

- [ ] 8. Review before committing
  - [x] 8.1 Run `frontend-reviewer` and `security-reviewer` on the diff and fix what they find
    - _Requirements: 9.3, 10.5_
  - [ ] 8.2 Look at the APP2 board in the editor, the owner view, a public link and a PDF export, in light, dark and Kiroween (a person does this, or `screenshot_dashboard` through MCP)
    - _Requirements: 7.1, 7.3, 7.4_
