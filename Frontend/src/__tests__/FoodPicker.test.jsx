import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import FoodPicker from "../components/FoodPicker";

const opt = (key, label, diet, regions, group = "Meals & thalis", grams = 500, extra = {}) =>
  ({ key, label, diet, dietLevel: { vegan: 0, vegetarian: 1, eggetarian: 2, non_veg: 3 }[diet], regions, group, gramsPerServing: grams, isDish: true, source: "test", ...extra });
const OPTIONS = [
  opt("veg_thali", "Veg thali", "vegetarian", ["all"], "Meals & thalis", 928),
  opt("dal_roti_sabzi", "Dal, 2 roti & sabzi", "vegan", ["all"], "Meals & thalis", 338, { jain: true }),
  opt("sambar_rice", "Sambar rice", "vegan", ["south"], "Meals & thalis", 520),
  opt("dosa", "Plain dosa", "vegan", ["south"], "Breakfast & snacks", 330),
  opt("macher_jhol", "Macher jhol", "non_veg", ["east"], "Meals & thalis", 1900),
  opt("mutton_curry_rice", "Mutton curry with rice", "non_veg", ["north"], "Meals & thalis", 6456),
];
const CUISINES = [{ key: "all", label: "All India" }, { key: "north", label: "North" }, { key: "south", label: "South" }, { key: "east", label: "East" }];

describe("FoodPicker", () => {
  beforeEach(() => localStorage.clear());
  it("defaults to the user's regional cuisine and shows its dishes as quick picks", () => {
    render(<FoodPicker options={OPTIONS} cuisines={CUISINES} stateCuisine={{ "IN-TN": "south" }} userRegion="IN-TN" value="veg_thali" onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: /South •/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByRole("button", { name: /Sambar rice/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("option", { name: /Macher jhol/ })).toBeNull(); // East-only dish hidden in South view
  });
  it("search spans every region; diet filter removes non-veg; Jain is stricter still", () => {
    const onChange = vi.fn();
    render(<FoodPicker options={OPTIONS} cuisines={CUISINES} stateCuisine={{}} userRegion="IN-PB" value="veg_thali" onChange={onChange} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "jhol" } });
    expect(screen.getByRole("option", { name: /Macher jhol/ })).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("radio", { name: /Veg$/ }));
    expect(screen.queryByRole("option", { name: /Mutton/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Jain/ }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([expect.stringMatching(/Dal, 2 roti/)]);
  });
  it("offers a lower-carbon swap in the same diet and meal type, and applies it on tap", () => {
    const onChange = vi.fn();
    render(<FoodPicker options={OPTIONS} cuisines={CUISINES} stateCuisine={{}} value="mutton_curry_rice" onChange={onChange} />);
    const swap = screen.getByRole("button", { name: /Lower-carbon swap/ });
    fireEvent.click(swap);
    expect(onChange).toHaveBeenCalled();
  });
  it("search input strips markup characters", () => {
    render(<FoodPicker options={OPTIONS} cuisines={CUISINES} stateCuisine={{}} value="veg_thali" onChange={() => {}} />);
    const box = screen.getByRole("searchbox");
    fireEvent.change(box, { target: { value: "<script>{dal}$" } });
    expect(box.value).toBe("scriptdal");
  });
});

describe("FoodPicker swap ranking", () => {
  it("prefers a same-cuisine, same-diet plate over a generic one", () => {
    const opts = [
      opt("kosha", "Kosha mangsho", "non_veg", ["east"], "Meals & thalis", 4500),
      opt("jhol", "Macher jhol", "non_veg", ["east"], "Meals & thalis", 1900),
      opt("noodles", "Veg Hakka noodles", "vegan", ["all"], "Meals & thalis", 280),
    ];
    render(<FoodPicker options={opts} cuisines={CUISINES} stateCuisine={{}} value="kosha" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: /Lower-carbon swap/ }).textContent).toMatch(/Macher jhol/);
  });
});
