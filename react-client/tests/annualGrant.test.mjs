import test from "node:test";
import assert from "node:assert/strict";
import { annualGrantEnd } from "../src/features/school/model/annualGrant.ts";

test("annual school grants include the last day before the anniversary", () => {
  assert.equal(annualGrantEnd("2027-01-01"), "2027-12-31");
  assert.equal(annualGrantEnd("2027-09-01"), "2028-08-31");
  assert.equal(annualGrantEnd("2027-03-01"), "2028-02-29");
});

test("Feb 29 follows the same LocalDate adjustment as the payment service", () => {
  assert.equal(annualGrantEnd("2028-02-29"), "2029-02-27");
});

test("incomplete and invalid dates do not produce a grant preview", () => {
  for (const value of ["", "2027-02-", "2027-02-29", "2027-13-01"]) assert.equal(annualGrantEnd(value), "");
});
