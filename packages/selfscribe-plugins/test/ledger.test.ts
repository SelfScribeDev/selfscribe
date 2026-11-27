// @vitest-environment happy-dom
// `ledger`: journal entries posted to T-accounts, with the check that the books balance.

import { describe, expect, it } from "vitest";
import { createLedgerClient, parseLedger } from "../src/client/ledger.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createLedgerClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const bakery = "# The bakery's first week\nOwner puts in cash: Cash £5,000 / Capital £5,000\nBuy an oven: Equipment 2,400 / Cash 2,400\nBuy flour on credit: Stock 300 / Suppliers 300 | invoice 117\n> Sell bread for cash: Cash 450 / Sales 450\nPay the flour bill: Suppliers 300 / cash 300";

describe("ledger", () => {
  it("reads each entry's sides and posts them to accounts in the order they are named", () => {
    const l = parseLedger(bakery);
    expect(l.problems).toEqual([]);
    expect(l.title).toBe("The bakery's first week");
    expect(l.entries.map((e) => [e.n, e.what, e.lit])).toEqual([
      [1, "Owner puts in cash", false],
      [2, "Buy an oven", false],
      [3, "Buy flour on credit", false],
      [4, "Sell bread for cash", true],
      [5, "Pay the flour bill", false],
    ]);
    expect(l.entries[2]?.note).toBe("invoice 117");
    // "cash" and "Cash" are one account, named as first written.
    expect(l.accounts.map((a) => a.name)).toEqual(["Cash", "Capital", "Equipment", "Stock", "Suppliers", "Sales"]);
    const cash = l.accounts[0];
    expect(cash?.debits).toEqual([{ n: 1, amount: 5000 }, { n: 4, amount: 450 }]);
    expect(cash?.credits).toEqual([{ n: 2, amount: 2400 }, { n: 5, amount: 300 }]);
    expect(cash?.balance).toBe(2750);
    expect(l.accounts.map((a) => a.balance)).toEqual([2750, -5000, 2400, 300, 0, -450]);
    expect([l.debits, l.credits, l.sign]).toEqual([8450, 8450, "£"]);
  });

  it("splits a side at + and fills in the one amount left off", () => {
    const l = parseLedger("Takings: Cash 300 + Bank / Sales 500\nDr Rent 1.2k / Cr Bank");
    expect(l.problems).toEqual([]);
    expect(l.entries[0]?.debits).toEqual([{ account: "Cash", amount: 300 }, { account: "Bank", amount: 200 }]);
    expect(l.entries[1]).toMatchObject({ debits: [{ account: "Rent", amount: 1200 }], credits: [{ account: "Bank", amount: 1200 }] });
    expect(l.accounts.find((a) => a.name === "Bank")?.balance).toBe(-1000);
  });

  it("says in words when an entry's sides differ, and keeps it so the totals show it", () => {
    const l = parseLedger("Pay rent: Rent 300 / Cash 250\nSell: Cash 80.50 / Sales 80.50");
    expect(l.problems).toEqual([{ line: 1, message: '"Pay rent" puts 300 on the debit side and 250 on the credit side, and the two sides of an entry must be equal' }]);
    expect([l.debits, l.credits, l.pence]).toEqual([380.5, 330.5, true]);
  });

  it("says what it cannot read, and still draws the rest", () => {
    const l = parseLedger("  Buy stock :  Stock 500  /  Cash 500  \nA sentence with no sides\nSplit: a / b / c\nRefund: 40 / Cash 40\nOdd: Stock / Cash\nGift: Stock 20 /");
    expect(l.entries.map((e) => e.what)).toEqual(["Buy stock"]);
    expect(l.problems.map((p) => p.line)).toEqual([2, 3, 4, 5, 6]);
    expect(l.problems[0]?.message).toContain('("A sentence with no sides" has no / between the sides)');
    expect(l.problems[1]?.message).toContain("has more than one /");
    expect(l.problems[2]?.message).toBe('"40" needs an account name before the amount');
    expect(l.problems[3]?.message).toBe('"Odd" needs an amount on each account, or on all but one');
    expect(l.problems[4]?.message).toContain("has a side with no account on it");
  });

  it("draws a T an account, each amount with its entry's number, its totals and balance", () => {
    const el = draw(bakery);
    expect(texts(el, ".selfp-lg-name")).toEqual(["Cash", "Capital", "Equipment", "Stock", "Suppliers", "Sales"]);
    const cash = el.querySelector(".selfp-lg-t") as Element;
    expect(texts(cash, ".selfp-lg-side.is-dr .selfp-lg-post")).toEqual(["15,000", "4450"]);
    expect(texts(cash, ".selfp-lg-side.is-cr .selfp-lg-ref")).toEqual(["2", "5"]);
    expect(texts(cash, ".selfp-lg-sum")).toEqual(["5,450", "2,700"]);
    expect(cash.querySelector(".selfp-lg-bal")?.textContent).toBe("Balance 2,750 debit");
    expect(cash.getAttribute("aria-label")).toBe("Cash: debits 5,000 (entry 1), 450 (entry 4); credits 2,400 (entry 2), 300 (entry 5); balance 2,750 debit");
    // One amount a side needs no total; a nil balance says so.
    const suppliers = el.querySelectorAll(".selfp-lg-t")[4] as Element;
    expect(suppliers.querySelectorAll(".selfp-lg-sum")).toHaveLength(0);
    expect(suppliers.querySelector(".selfp-lg-bal")?.textContent).toBe("Balance nil");
    expect(el.querySelectorAll(".selfp-lg-post.is-lit")).toHaveLength(2);
  });

  it("numbers the entries, lights an entry's amounts when it is pointed at, and checks the whole", () => {
    const el = draw(bakery);
    expect(texts(el, ".selfp-lg-entry .selfp-lg-num")).toEqual(["1", "2", "3", "4", "5"]);
    expect(el.querySelector(".selfp-lg-entry")?.getAttribute("aria-label")).toBe("1. Owner puts in cash: debit Cash 5,000; credit Capital 5,000");
    const second = el.querySelectorAll(".selfp-lg-entry")[1] as HTMLElement;
    second.dispatchEvent(new Event("focus"));
    expect(el.querySelector(".selfp-lg-root")?.classList.contains("has-on")).toBe(true);
    expect(texts(el, ".selfp-lg-post.is-on .selfp-lg-amt")).toEqual(["2,400", "2,400"]);
    second.dispatchEvent(new Event("blur"));
    expect(el.querySelector(".selfp-lg-root")?.classList.contains("has-on")).toBe(false);
    expect(el.querySelector(".selfp-lg-check.is-even")?.textContent).toBe("Debits £8,450 and credits £8,450 are equal: the books balance.");
  });

  it("says by how much the books are out, and leaves plain text alone", () => {
    const el = draw("Pay rent: Rent 300 / Cash 250");
    expect(el.querySelector(".selfp-lg-check.is-off")?.textContent).toBe("Debits 300 and credits 250 differ by 50: the books do not balance.");
    expect(el.querySelector(".selfp-lg-entry.is-off .selfp-lg-off")?.textContent).toBe("debits 300, credits 250");
    expect(el.querySelector(".selfp-problem")?.textContent).toContain("Line 1:");
    expect(draw("Bought flour and paid the rent.").classList.contains("selfp-ledger")).toBe(false);
  });
});
