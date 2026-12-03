import { describe, it, expect } from "vitest";
import samples from "./fixtures/ocr-samples.json";
import { parseElectricityBill, parseTransitTicket, findDates } from "../utils/docParsers";

// `samples` is REAL Tesseract output from photos of sample Indian bills/tickets
// (fixtures/*.jpg), including the OCR's own noise - not hand-typed text.
describe("electricity bill reader (India)", () => {
  it("PSPCL bill: 342 units over 60 days, Punjab, consumer number", () => {
    const r = parseElectricityBill(samples.bill_pspcl);
    expect(r.units).toBe(342);
    expect(r.days).toBe(60);
    expect(r.state).toBe("IN-PB");
    expect(r.consumerNo).toBe("3001234567");
    expect(r.readingDiff).toBe(342);
  });
  it("BSES (Delhi) bill: 198 units, 31 days", () => {
    const r = parseElectricityBill(samples.bill_bses);
    expect(r.units).toBe(198);
    expect(r.days).toBe(31);
    expect(r.state).toBe("IN-DL");
  });
  it("meter readings beat a mis-read label", () => {
    const r = parseElectricityBill("PREVIOUS READING 1000\nPRESENT READING 1250\nUNITS CONSUMED 9999");
    expect(r.units).toBe(250);
    expect(r.unitsFrom).toBe("readings");
  });
  it("garbage text gives no units and low confidence, never a crash", () => {
    const r = parseElectricityBill("hello world");
    expect(r.units).toBeNull();
    expect(r.confidence).toBeLessThan(0.3);
    expect(parseElectricityBill("").units).toBeNull();
    expect(parseElectricityBill(null).units).toBeNull();
  });
});

describe("transit ticket reader (India)", () => {
  it("Delhi Metro ticket", () => {
    const r = parseTransitTicket(samples.ticket_dmrc);
    expect(r.operator).toBe("Delhi Metro");
    expect(r.mode).toBe("rail_metro");
    expect(r.date).toBe("2026-11-28");
    expect(r.ticketNo).toBe("DM8834721159");
    expect(r.fare).toBe(64);
  });
  it("PRTC / PUNBUS ticket", () => {
    const r = parseTransitTicket(samples.ticket_prtc);
    expect(r.mode).toBe("public_transit");
    expect(r.date).toBe("2026-11-27");
    expect(r.ticketNo).toBe("0098812");
  });
  it("understands Indian date formats", () => {
    expect(findDates("05/11/2026 and 5-NOV-26 and 05.11.2026")).toEqual(["2026-11-05", "2026-11-05", "2026-11-05"]);
    expect(findDates("99/99/9999 and 12/13/2026")).toEqual([]); // impossible day/month rejected
  });
});
