import { useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import { useT } from "../i18n/LanguageContext";

const DIET_LEVEL = { vegan: 0, vegetarian: 1, eggetarian: 2, non_veg: 3 };
const DIET_CHIPS = [
  ["all", "calc.dietAll"], ["vegan", "calc.dietVegan"], ["vegetarian", "calc.dietVeg"],
  ["eggetarian", "calc.dietEgg"], ["non_veg", "calc.dietNonVeg"], ["jain", "calc.dietJain"],
];
const DIET_NAME = { vegan: "Vegan", vegetarian: "Vegetarian", eggetarian: "Contains egg", non_veg: "Non-vegetarian" };
const GROUP_ORDER = ["Meals & thalis", "Breakfast & snacks", "Street food", "Sweets & desserts", "Drinks",
  "Grains & rotis", "Dal & pulses", "Sabzi & fruit", "Dairy", "Plant protein", "Eggs", "Meat & fish"];

const store = {
  get: (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const kgLabel = (g) => `${(g / 1000).toFixed(2)} kg`;

/**
 * Food picker built for India's variety: diet (incl. Jain), regional cuisine
 * (defaults to the user's state, any region one tap away), free-text search
 * across 180+ dishes, quick-pick cards for the region, and a lower-carbon swap
 * within the same diet and meal type.
 */
export default function FoodPicker({ options, cuisines = [], stateCuisine = {}, userRegion, value, onChange }) {
  const { t } = useT();
  const home = stateCuisine[userRegion] || "all";
  const [diet, setDietState] = useState(() => store.get("cc_diet", "all"));
  const [cuisine, setCuisineState] = useState(() => store.get("cc_cuisine", home));
  const [q, setQ] = useState("");
  const setDiet = (d) => { setDietState(d); store.set("cc_diet", d); };
  const setCuisine = (c) => { setCuisineState(c); store.set("cc_cuisine", c); };

  const dietOk = (o) => diet === "all" ? true : diet === "jain" ? o.jain : (o.dietLevel ?? DIET_LEVEL[o.diet] ?? 3) <= DIET_LEVEL[diet];
  const cuisineOk = (o) => cuisine === "all" || (o.regions || ["all"]).includes(cuisine) || (o.regions || []).includes("all");

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return options.filter((o) => dietOk(o) && (needle ? o.label.toLowerCase().includes(needle) : cuisineOk(o)));
  }, [options, diet, cuisine, q]); // eslint-disable-line react-hooks/exhaustive-deps

  // Region's own signature dishes first (not the all-India staples)
  const quick = useMemo(() => {
    if (q || cuisine === "all") return [];
    return options.filter((o) => dietOk(o) && o.isDish && (o.regions || []).includes(cuisine) && o.group !== "Drinks").slice(0, 6);
  }, [options, diet, cuisine, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const g = [...new Set(visible.map((o) => o.group))];
    return g.sort((a, b) => (GROUP_ORDER.indexOf(a) + 99) % 99 - (GROUP_ORDER.indexOf(b) + 99) % 99);
  }, [visible]);

  useEffect(() => {
    if (visible.length && !visible.some((o) => o.key === value)) onChange(visible[0].key);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = options.find((o) => o.key === value);
  // A swap that makes sense: same meal type, a diet you eat, and from the same
  // cuisine (a Bengali fish curry suggests Bengali dishes, a thali suggests
  // everyday all-India plates), then the lowest-carbon of those.
  const sharesCuisine = (o) => {
    const mine = (selected?.regions || ["all"]).filter((r) => r !== "all");
    const theirs = o.regions || ["all"];
    return theirs.includes("all") || mine.some((r) => theirs.includes(r));
  };
  // Rank: same regional cuisine first, then same diet, then the closest plate
  // that still cuts at least 40% - so Bengali mutton suggests macher jhol,
  // not noodles.
  const mineRegions = (selected?.regions || []).filter((r) => r !== "all");
  const score = (o) => (mineRegions.some((r) => (o.regions || []).includes(r)) ? 2 : 0) + (o.diet === selected.diet ? 1 : 0);
  const swap = selected && options
    .filter((o) => dietOk(o) && o.group === selected.group && o.key !== selected.key && sharesCuisine(o)
      && o.gramsPerServing < selected.gramsPerServing * 0.6 && (DIET_LEVEL[o.diet] ?? 3) <= (DIET_LEVEL[selected.diet] ?? 3))
    .sort((a, b) => score(b) - score(a) || b.gramsPerServing - a.gramsPerServing)[0];
  const regionLabel = (k) => cuisines.find((c) => c.key === k)?.label || k;

  return (
    <div className="food-picker">
      <div className="fp-row">
        <label className="field-label" id="diet-lbl">{t("calc.diet")}</label>
        <div className="diet-row" role="radiogroup" aria-labelledby="diet-lbl">
          {DIET_CHIPS.map(([k, key]) => (
            <button key={k} type="button" role="radio" aria-checked={diet === k}
              className={`diet-chip diet-chip--${k} ${diet === k ? "is-active" : ""}`} onClick={() => setDiet(k)}>
              <Icon name={k} size={15} /> {t(key)}
            </button>
          ))}
        </div>
      </div>

      <div className="fp-row">
        <label className="field-label" id="cuisine-lbl">
          {t("calc.cuisine")}
          {home !== "all" && <span className="fp-home"><Icon name="region" size={13} /> {t("calc.yourRegion")}: {regionLabel(home)}</span>}
        </label>
        <div className="seg" role="radiogroup" aria-labelledby="cuisine-lbl">
          {cuisines.map((c) => (
            <button key={c.key} type="button" role="radio" aria-checked={cuisine === c.key}
              className={`seg-btn ${cuisine === c.key ? "is-active" : ""}`} onClick={() => { setCuisine(c.key); setQ(""); }}>
              {c.label}{c.key === home && home !== "all" ? " •" : ""}
            </button>
          ))}
        </div>
      </div>

      <div className="fp-search">
        <Icon name="search" size={17} />
        <input className="field" type="search" value={q} maxLength={40} placeholder={t("calc.searchFood")}
          aria-label={t("calc.searchFood")} onChange={(e) => setQ(e.target.value.replace(/[<>{}$]/g, ""))} />
        <span className="fp-count" aria-live="polite">{visible.length} {t("calc.dishes")}</span>
      </div>

      {quick.length > 0 && (
        <div className="fp-quick" aria-label={`Popular in ${regionLabel(cuisine)}`}>
          {quick.map((o) => (
            <button key={o.key} type="button" className={`fp-card ${value === o.key ? "is-active" : ""}`} onClick={() => onChange(o.key)}>
              <span className={`diet-dot diet-dot--${o.diet}`} aria-hidden="true" />
              <span className="fp-card-name">{o.label}</span>
              <span className="fp-card-kg">{kgLabel(o.gramsPerServing)}</span>
            </button>
          ))}
        </div>
      )}

      <label className="field-label" htmlFor="f-item">{t("calc.whatAte")}</label>
      {visible.length === 0 ? (
        <p className="field-hint field-hint--warn">{t("calc.noFood")}</p>
      ) : (
        <select id="f-item" className="field" value={value} onChange={(e) => onChange(e.target.value)}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {visible.filter((o) => o.group === g).map((o) => (
                <option key={o.key} value={o.key}>{o.label} — {kgLabel(o.gramsPerServing)}</option>
              ))}
            </optgroup>
          ))}
        </select>
      )}

      {selected && (
        <div className="food-facts" key={selected.key}>
          <span className={`diet-dot diet-dot--${selected.diet}`} aria-hidden="true" />
          <p className="field-hint">
            <strong>{DIET_NAME[selected.diet]}</strong>
            {selected.jain ? " · Jain-friendly" : ""}
            {(selected.regions || []).filter((r) => r !== "all").length ? ` · ${selected.regions.filter((r) => r !== "all").map(regionLabel).join(", ")}` : ""}
            {" · "}{selected.source}{selected.note ? ` · ${selected.note}` : ""}
          </p>
        </div>
      )}
      {swap && (
        <button type="button" className="swap-hint" onClick={() => onChange(swap.key)}>
          <Icon name="leaf" size={15} />
          <span>{t("calc.swap")}: <strong>{swap.label}</strong> — {kgLabel(swap.gramsPerServing)},{" "}
            {Math.round((1 - swap.gramsPerServing / selected.gramsPerServing) * 100)}% {t("calc.less")}</span>
          <Icon name="up" size={15} className="swap-go" />
        </button>
      )}
    </div>
  );
}
