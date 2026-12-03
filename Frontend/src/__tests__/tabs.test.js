import { describe, it, expect } from "vitest";
import { keepActiveTabInView } from "../utils/motion";

const rect = (left, width) => () => ({ left, width, right: left + width });
function row(activeLeft) {
  const list = document.createElement("div");
  list.innerHTML = '<button class="tab is-active">x</button>';
  list.getBoundingClientRect = rect(0, 300);
  list.firstChild.getBoundingClientRect = rect(activeLeft, 100);
  return list;
}

describe("keepActiveTabInView", () => {
  it("centres a selected tab that is off screen, once", () => {
    const list = row(500);
    keepActiveTabInView(list);
    expect(list.scrollLeft).toBe(400);
    list.scrollLeft = 0; // the person swipes back: leave it alone
    keepActiveTabInView(list);
    expect(list.scrollLeft).toBe(0);
  });

  it("does not move a tab that is already visible", () => {
    const list = row(50);
    keepActiveTabInView(list);
    expect(list.scrollLeft).toBe(0);
  });
});
