import test from "node:test";
import assert from "node:assert/strict";
import { resolveActivityEstimate } from "../../src/data/activityKeyMapping.js";

test("electricity suggestions are quantifiable: baseline appliance emits more than its greener swap", () => {
  const pairs = [
    ["standby_power_overnight", "devices_off_overnight"],
    ["long_hot_shower", "short_hot_shower"],
    ["old_air_conditioner", "inverter_air_conditioner"],
    ["incandescent_lighting", "led_lighting"],
  ];
  for (const [base, better] of pairs) {
    const a = resolveActivityEstimate({ activityKey: base, quantity: 1 });
    const b = resolveActivityEstimate({ activityKey: better, quantity: 1 });
    assert.ok(a.co2eKg > b.co2eKg, `${base} should exceed ${better}`);
    assert.match(a.factorSource, /CEA v22/);
  }
  // 2.5 kWh x 675 g/kWh (CEA v22.0)
  assert.equal(resolveActivityEstimate({ activityKey: "long_hot_shower", quantity: 1 }).co2eKg, 1.6875);
});
