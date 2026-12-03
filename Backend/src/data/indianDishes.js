/**
 * Regional Indian dishes, one plate / one serving each, built from a
 * RAW-INGREDIENT recipe (grams). Every number the app shows for these is
 * Σ grams × kg CO2e per kg (Poore & Nemecek 2018, see FOOD_PER_KG), so it can
 * be checked by hand. Recipes are typical home portions, not restaurant ones.
 *
 * Milk products are written as their milk-equivalent (curd ≈ milk,
 * khoya ≈ 4.5 g milk per g, chhena/paneer ≈ 5 g milk per g) so no dairy
 * category is guessed. Cooking fuel is logged separately (Cooking gas tab).
 *
 * Fields: [key, label, cuisine regions, group, diet, jain?, recipe]
 *   regions: north | south | east | west | northeast | central | all
 *   diet:    vegan | vegetarian | eggetarian | non_veg (most permissive it fits)
 */

/** Which cuisine a state's users see first. Everyone can switch to any region. */
export const STATE_CUISINE = {
  "IN-PB": "north", "IN-HR": "north", "IN-HP": "north", "IN-JK": "north", "IN-LA": "north", "IN-DL": "north",
  "IN-CH": "north", "IN-UT": "north", "IN-UP": "north", "IN-RJ": "west",
  "IN-GJ": "west", "IN-MH": "west", "IN-GA": "west", "IN-DH": "west",
  "IN-MP": "central", "IN-CT": "central",
  "IN-KA": "south", "IN-KL": "south", "IN-TN": "south", "IN-AP": "south", "IN-TG": "south", "IN-PY": "south", "IN-LD": "south",
  "IN-WB": "east", "IN-OR": "east", "IN-BR": "east", "IN-JH": "east", "IN-AN": "east",
  "IN-AS": "northeast", "IN-AR": "northeast", "IN-MN": "northeast", "IN-ML": "northeast", "IN-MZ": "northeast",
  "IN-NL": "northeast", "IN-SK": "northeast", "IN-TR": "northeast",
};

export const CUISINES = [
  { key: "all", label: "All India" },
  { key: "north", label: "North" },
  { key: "south", label: "South" },
  { key: "east", label: "East" },
  { key: "west", label: "West" },
  { key: "northeast", label: "North-East" },
  { key: "central", label: "Central" },
];

const M = "Meals & thalis", B = "Breakfast & snacks", S = "Street food", SW = "Sweets & desserts", D = "Drinks";

// prettier-ignore
export const REGIONAL_DISHES = [
  // ---------------- NORTH ----------------
  ["sarson_saag_makki", "Sarson da saag with makki di roti", ["north"], M, "vegetarian", false, { vegetables: 200, maize: 80, milk: 20, mustard_oil: 10 }],
  ["dal_makhani_roti", "Dal makhani with 2 roti", ["north"], M, "vegetarian", true, { other_pulses: 50, milk: 60, wheat: 80, soybean_oil: 10 }],
  ["kadhi_chawal", "Kadhi chawal", ["north", "west"], M, "vegetarian", false, { milk: 150, other_pulses: 20, rice: 80, onions: 20, soybean_oil: 8 }],
  ["chole_kulche", "Chole kulche", ["north"], M, "vegetarian", false, { other_pulses: 60, wheat: 100, milk: 20, onions: 30, tomatoes: 30, soybean_oil: 12 }],
  ["aloo_gobi_roti", "Aloo gobi with 2 roti", ["north"], M, "vegan", false, { potatoes: 100, vegetables: 100, wheat: 80, soybean_oil: 10 }],
  ["baingan_bharta_roti", "Baingan bharta with 2 roti", ["north"], M, "vegan", false, { vegetables: 180, onions: 30, tomatoes: 30, wheat: 80, mustard_oil: 10 }],
  ["palak_paneer_roti", "Palak paneer with 2 roti", ["north"], M, "vegetarian", true, { paneer: 80, vegetables: 150, wheat: 80, soybean_oil: 10 }],
  ["shahi_paneer_naan", "Shahi paneer with naan", ["north"], M, "vegetarian", false, { paneer: 100, milk: 50, nuts: 10, wheat: 100, soybean_oil: 12, onions: 30 }],
  ["butter_chicken_naan", "Butter chicken with naan", ["north"], M, "non_veg", false, { poultry: 150, tomatoes: 60, milk: 60, wheat: 100, soybean_oil: 12 }],
  ["tandoori_chicken", "Tandoori chicken (half)", ["north"], M, "non_veg", false, { poultry: 250, milk: 50, soybean_oil: 5 }],
  ["chicken_tikka", "Chicken tikka (6 pieces)", ["north"], S, "non_veg", false, { poultry: 150, milk: 40, soybean_oil: 5 }],
  ["rogan_josh_rice", "Rogan josh with rice", ["north"], M, "non_veg", false, { lamb_mutton: 150, milk: 30, rice: 80, mustard_oil: 12 }],
  ["seekh_kebab", "Mutton seekh kebab (4)", ["north"], S, "non_veg", false, { lamb_mutton: 120, onions: 20, soybean_oil: 5 }],
  ["nihari_naan", "Nihari with naan", ["north"], M, "non_veg", false, { lamb_mutton: 150, wheat: 110, soybean_oil: 15 }],
  ["lucknowi_biryani", "Lucknowi mutton biryani", ["north"], M, "non_veg", false, { lamb_mutton: 120, rice: 100, milk: 40, soybean_oil: 15 }],
  ["rajma_roti", "Rajma with 2 roti", ["north"], M, "vegan", false, { other_pulses: 50, wheat: 80, tomatoes: 30, onions: 30, soybean_oil: 10 }],
  ["paneer_paratha", "Paneer paratha with curd (2)", ["north"], B, "vegetarian", true, { wheat: 100, paneer: 60, milk: 100, soybean_oil: 15 }],
  ["gobi_paratha", "Gobi paratha with curd (2)", ["north"], B, "vegetarian", true, { wheat: 100, vegetables: 100, milk: 100, soybean_oil: 15 }],
  ["aloo_tikki", "Aloo tikki chaat", ["north"], S, "vegetarian", false, { potatoes: 120, other_pulses: 20, milk: 50, soybean_oil: 15 }],
  ["golgappe", "Golgappe / pani puri (6)", ["north", "west"], S, "vegan", false, { wheat: 40, potatoes: 50, other_pulses: 20, soybean_oil: 15 }],
  ["samosa_chaat", "Samosa chaat", ["north"], S, "vegetarian", false, { wheat: 50, potatoes: 80, other_pulses: 30, milk: 50, soybean_oil: 20 }],
  ["kathi_roll_chicken", "Chicken kathi roll", ["north", "east"], S, "non_veg", false, { wheat: 70, poultry: 80, eggs: 50, onions: 20, soybean_oil: 10 }],
  ["kathi_roll_paneer", "Paneer kathi roll", ["north", "east"], S, "vegetarian", false, { wheat: 70, paneer: 60, onions: 20, soybean_oil: 10 }],
  ["lassi", "Lassi (1 glass)", ["north"], D, "vegetarian", true, { milk: 200, cane_sugar: 20 }],
  ["gajar_halwa", "Gajar ka halwa (1 bowl)", ["north"], SW, "vegetarian", false, { root_veg: 150, milk: 100, cane_sugar: 25, soybean_oil: 8, nuts: 5 }],
  ["jalebi", "Jalebi (100 g)", ["north", "central"], SW, "vegetarian", true, { wheat: 40, cane_sugar: 50, soybean_oil: 15, milk: 5 }],
  ["kheer", "Kheer (1 bowl)", ["all"], SW, "vegetarian", true, { milk: 200, rice: 20, cane_sugar: 25, nuts: 5 }],
  ["gulab_jamun", "Gulab jamun (2)", ["all"], SW, "vegetarian", true, { milk: 180, wheat: 10, cane_sugar: 40, soybean_oil: 10 }],
  ["besan_ladoo", "Besan ladoo (2)", ["all"], SW, "vegetarian", true, { other_pulses: 40, cane_sugar: 30, soybean_oil: 15 }],
  ["suji_halwa", "Suji halwa (1 bowl)", ["all"], SW, "vegetarian", true, { wheat: 40, cane_sugar: 30, soybean_oil: 15, milk: 50 }],

  // ---------------- SOUTH ----------------
  ["sambar_rice", "Sambar rice", ["south"], M, "vegan", false, { rice: 100, other_pulses: 30, vegetables: 100, soybean_oil: 8 }],
  ["rasam_rice", "Rasam rice", ["south"], M, "vegan", false, { rice: 100, other_pulses: 15, tomatoes: 60, soybean_oil: 5 }],
  ["curd_rice", "Curd rice", ["south"], M, "vegetarian", true, { rice: 80, milk: 150, soybean_oil: 3 }],
  ["lemon_rice", "Lemon rice", ["south"], M, "vegan", true, { rice: 90, groundnuts: 15, soybean_oil: 8 }],
  ["bisi_bele_bath", "Bisi bele bath", ["south"], M, "vegetarian", false, { rice: 70, other_pulses: 40, vegetables: 80, soybean_oil: 8, milk: 10 }],
  ["ven_pongal", "Ven pongal", ["south"], B, "vegetarian", true, { rice: 60, other_pulses: 30, milk: 10, soybean_oil: 8, nuts: 5 }],
  ["plain_dosa", "Plain dosa with chutney (2)", ["south"], B, "vegan", true, { rice: 60, other_pulses: 20, coconut: 30, soybean_oil: 8 }],
  ["uttapam", "Onion uttapam (2)", ["south"], B, "vegan", false, { rice: 70, other_pulses: 25, onions: 40, soybean_oil: 10 }],
  ["medu_vada", "Medu vada with sambar (2)", ["south"], B, "vegan", false, { other_pulses: 60, vegetables: 50, soybean_oil: 20 }],
  ["pesarattu", "Pesarattu with upma", ["south"], B, "vegan", false, { other_pulses: 60, wheat: 30, onions: 20, soybean_oil: 10 }],
  ["appam_stew_veg", "Appam with vegetable stew", ["south"], B, "vegan", true, { rice: 70, coconut: 60, vegetables: 120, palm_oil: 5 }],
  ["puttu_kadala", "Puttu with kadala curry", ["south"], B, "vegan", true, { rice: 70, coconut: 40, other_pulses: 50, palm_oil: 8 }],
  ["ragi_mudde", "Ragi mudde with saaru (2)", ["south"], M, "vegan", true, { maize: 100, other_pulses: 20, tomatoes: 40, soybean_oil: 5 }],
  ["avial_rice", "Avial with rice", ["south"], M, "vegetarian", true, { vegetables: 180, coconut: 50, milk: 50, rice: 80, palm_oil: 10 }],
  ["kerala_meals", "Kerala sadya (banana-leaf meal)", ["south"], M, "vegetarian", false, { rice: 130, other_pulses: 30, vegetables: 200, coconut: 50, milk: 80, palm_oil: 12, bananas: 50 }],
  ["parotta_beef_fry", "Kerala parotta with beef fry", ["south"], M, "non_veg", false, { wheat: 100, beef_dairy: 120, onions: 30, palm_oil: 18 }],
  ["parotta_veg_kurma", "Parotta with veg kurma", ["south"], M, "vegan", false, { wheat: 100, vegetables: 120, coconut: 30, palm_oil: 15 }],
  ["fish_moilee_appam", "Fish moilee with appam", ["south"], M, "non_veg", false, { fish_farmed: 130, coconut: 60, rice: 70, palm_oil: 8 }],
  ["chettinad_chicken_rice", "Chettinad chicken with rice", ["south"], M, "non_veg", false, { poultry: 150, rice: 90, onions: 30, tomatoes: 30, soybean_oil: 12 }],
  ["hyderabadi_chicken_biryani", "Hyderabadi chicken biryani", ["south"], M, "non_veg", false, { poultry: 130, rice: 110, milk: 40, soybean_oil: 15, onions: 30 }],
  ["hyderabadi_mutton_biryani", "Hyderabadi mutton biryani", ["south"], M, "non_veg", false, { lamb_mutton: 130, rice: 110, milk: 40, soybean_oil: 15, onions: 30 }],
  ["haleem", "Haleem (1 bowl)", ["south", "north"], M, "non_veg", false, { lamb_mutton: 100, wheat: 50, other_pulses: 30, soybean_oil: 15 }],
  ["gongura_mutton_rice", "Gongura mutton with rice", ["south"], M, "non_veg", false, { lamb_mutton: 130, vegetables: 60, rice: 90, soybean_oil: 12 }],
  ["prawn_curry_rice", "Prawn curry with rice", ["south", "west"], M, "non_veg", false, { prawns: 100, coconut: 50, rice: 100, palm_oil: 8 }],
  ["egg_dosa", "Egg dosa (2)", ["south"], B, "eggetarian", false, { rice: 60, other_pulses: 20, eggs: 100, soybean_oil: 8 }],
  ["payasam", "Payasam (1 bowl)", ["south"], SW, "vegetarian", true, { milk: 180, rice: 15, cane_sugar: 25, nuts: 5 }],
  ["mysore_pak", "Mysore pak (2 pieces)", ["south"], SW, "vegan", true, { other_pulses: 25, cane_sugar: 40, soybean_oil: 25 }],
  ["tender_coconut", "Tender coconut water", ["south", "east"], D, "vegan", true, { coconut: 50 }],
  ["buttermilk_spiced", "Neer mor / spiced buttermilk", ["south"], D, "vegetarian", true, { milk: 80 }],

  // ---------------- EAST ----------------
  ["macher_jhol_bhaat", "Macher jhol with bhaat", ["east"], M, "non_veg", false, { fish_farmed: 120, potatoes: 50, rice: 100, mustard_oil: 12 }],
  ["shorshe_ilish", "Shorshe ilish with rice", ["east"], M, "non_veg", false, { fish_farmed: 130, rice: 100, mustard_oil: 15 }],
  ["chingri_malai", "Chingri malai curry with rice", ["east"], M, "non_veg", false, { prawns: 100, coconut: 50, rice: 100, mustard_oil: 10 }],
  ["kosha_mangsho", "Kosha mangsho with luchi", ["east"], M, "non_veg", false, { lamb_mutton: 130, potatoes: 50, wheat: 60, mustard_oil: 20 }],
  ["luchi_aloo_dum", "Luchi with aloo dum (4)", ["east"], B, "vegan", false, { wheat: 80, potatoes: 120, soybean_oil: 25 }],
  ["bengali_veg_thali", "Bengali veg thali (dal, shukto, bhaja, bhaat)", ["east"], M, "vegan", false, { rice: 120, other_pulses: 35, vegetables: 180, potatoes: 50, mustard_oil: 15 }],
  ["litti_chokha", "Litti chokha (3)", ["east"], M, "vegan", false, { wheat: 90, other_pulses: 40, vegetables: 100, potatoes: 60, mustard_oil: 10 }],
  ["sattu_paratha", "Sattu paratha with curd (2)", ["east"], B, "vegetarian", false, { wheat: 90, other_pulses: 40, onions: 20, milk: 100, mustard_oil: 12 }],
  ["pakhala_bhata", "Pakhala bhata with saga", ["east"], M, "vegetarian", true, { rice: 100, milk: 60, vegetables: 80, mustard_oil: 5 }],
  ["dalma_rice", "Dalma with rice", ["east"], M, "vegan", false, { other_pulses: 45, vegetables: 120, rice: 90, soybean_oil: 6 }],
  ["puchka", "Puchka (6)", ["east"], S, "vegan", false, { wheat: 40, potatoes: 60, other_pulses: 20, soybean_oil: 15 }],
  ["ghugni", "Ghugni (1 bowl)", ["east"], S, "vegan", false, { legumes: 60, onions: 20, potatoes: 30, mustard_oil: 8 }],
  ["egg_roll", "Egg roll (Kolkata)", ["east"], S, "eggetarian", false, { wheat: 70, eggs: 50, onions: 30, soybean_oil: 12 }],
  ["rasgulla", "Rasgulla (2)", ["east"], SW, "vegetarian", true, { milk: 250, cane_sugar: 40 }],
  ["mishti_doi", "Mishti doi (1 cup)", ["east"], SW, "vegetarian", true, { milk: 150, cane_sugar: 20 }],
  ["sandesh", "Sandesh (2)", ["east"], SW, "vegetarian", true, { milk: 200, cane_sugar: 20 }],

  // ---------------- WEST ----------------
  ["gujarati_thali", "Gujarati thali (dal, kadhi, shaak, rotli, bhaat)", ["west"], M, "vegetarian", false, { wheat: 70, rice: 60, other_pulses: 40, milk: 120, vegetables: 150, groundnuts: 10, cane_sugar: 10, soybean_oil: 12 }],
  ["dhokla", "Khaman dhokla (4 pieces)", ["west"], B, "vegan", true, { other_pulses: 60, cane_sugar: 8, soybean_oil: 6 }],
  ["thepla", "Methi thepla with curd (3)", ["west"], B, "vegetarian", true, { wheat: 90, vegetables: 30, milk: 100, soybean_oil: 12 }],
  ["khandvi", "Khandvi (1 plate)", ["west"], S, "vegetarian", true, { other_pulses: 40, milk: 80, soybean_oil: 8 }],
  ["undhiyu_puri", "Undhiyu with puri", ["west"], M, "vegan", false, { vegetables: 150, root_veg: 80, legumes: 30, wheat: 60, groundnuts: 15, soybean_oil: 30 }],
  ["dal_baati_churma", "Dal baati churma", ["west"], M, "vegetarian", true, { wheat: 120, other_pulses: 50, cane_sugar: 25, milk: 20, soybean_oil: 30 }],
  ["gatte_ki_sabzi", "Gatte ki sabzi with 2 roti", ["west"], M, "vegetarian", false, { other_pulses: 50, milk: 120, wheat: 80, soybean_oil: 12 }],
  ["ker_sangri_bajra", "Ker sangri with bajra roti", ["west"], M, "vegan", true, { vegetables: 100, maize: 80, soybean_oil: 15 }],
  ["misal_pav", "Misal pav", ["west"], S, "vegan", false, { other_pulses: 60, wheat: 60, onions: 30, soybean_oil: 15 }],
  ["vada_pav", "Vada pav (2)", ["west"], S, "vegan", false, { potatoes: 120, other_pulses: 30, wheat: 70, soybean_oil: 25 }],
  ["pav_bhaji", "Pav bhaji", ["west"], S, "vegetarian", false, { vegetables: 150, potatoes: 100, tomatoes: 50, wheat: 70, milk: 20, soybean_oil: 15 }],
  ["bhel_puri", "Bhel puri", ["west"], S, "vegan", false, { rice: 30, onions: 30, tomatoes: 30, groundnuts: 15, potatoes: 30 }],
  ["sabudana_khichdi", "Sabudana khichdi", ["west", "central"], B, "vegetarian", false, { cassava: 80, groundnuts: 25, milk: 10, soybean_oil: 10 }],
  ["kanda_poha", "Kanda poha", ["west", "central"], B, "vegan", false, { rice: 50, onions: 40, groundnuts: 15, soybean_oil: 8 }],
  ["goan_fish_curry_rice", "Goan fish curry rice", ["west"], M, "non_veg", false, { fish_farmed: 130, coconut: 60, rice: 100, palm_oil: 8 }],
  ["pork_vindaloo_rice", "Pork vindaloo with rice", ["west"], M, "non_veg", false, { pork: 150, onions: 30, rice: 90, soybean_oil: 12 }],
  ["bombil_fry", "Bombil fry (Bombay duck)", ["west"], S, "non_veg", false, { fish_farmed: 120, rice: 15, soybean_oil: 15 }],
  ["chicken_kolhapuri", "Chicken Kolhapuri with bhakri", ["west"], M, "non_veg", false, { poultry: 150, coconut: 30, maize: 70, soybean_oil: 12 }],
  ["shrikhand", "Shrikhand (1 bowl)", ["west"], SW, "vegetarian", true, { milk: 250, cane_sugar: 30 }],
  ["puran_poli", "Puran poli (2)", ["west"], SW, "vegetarian", true, { wheat: 60, other_pulses: 50, cane_sugar: 40, soybean_oil: 10 }],
  ["masala_chaas", "Masala chaas", ["west"], D, "vegetarian", true, { milk: 80 }],

  // ---------------- NORTH-EAST ----------------
  ["momos_veg", "Veg momos (8)", ["northeast", "north"], S, "vegan", false, { wheat: 80, vegetables: 100, soybean_oil: 5 }],
  ["momos_chicken", "Chicken momos (8)", ["northeast", "north"], S, "non_veg", false, { wheat: 80, poultry: 90, onions: 20, soybean_oil: 5 }],
  ["thukpa_veg", "Veg thukpa", ["northeast"], M, "vegan", false, { wheat: 80, vegetables: 150, soybean_oil: 5 }],
  ["thukpa_chicken", "Chicken thukpa", ["northeast"], M, "non_veg", false, { wheat: 80, poultry: 80, vegetables: 100, soybean_oil: 5 }],
  ["masor_tenga", "Masor tenga with rice (Assam)", ["northeast"], M, "non_veg", false, { fish_farmed: 120, tomatoes: 80, rice: 100, mustard_oil: 8 }],
  ["pork_bamboo_shoot", "Pork with bamboo shoot and rice", ["northeast"], M, "non_veg", false, { pork: 150, vegetables: 80, rice: 100, soybean_oil: 5 }],
  ["smoked_pork_naga", "Naga smoked pork with rice", ["northeast"], M, "non_veg", false, { pork: 150, vegetables: 40, rice: 100 }],
  ["jadoh", "Jadoh (Meghalaya)", ["northeast"], M, "non_veg", false, { rice: 100, pork: 80, onions: 20, soybean_oil: 5 }],
  ["eromba_rice", "Eromba with rice (Manipur)", ["northeast"], M, "non_veg", false, { vegetables: 150, potatoes: 50, fish_farmed: 20, rice: 100 }],
  ["aloo_pitika_rice", "Aloo pitika with rice and dal", ["northeast"], M, "vegan", false, { potatoes: 120, mustard_oil: 8, rice: 100, other_pulses: 30 }],
  ["assamese_thali", "Assamese veg thali", ["northeast"], M, "vegan", false, { rice: 120, other_pulses: 30, vegetables: 180, potatoes: 40, mustard_oil: 10 }],
  ["black_rice_kheer", "Black rice kheer (chak-hao)", ["northeast"], SW, "vegetarian", true, { rice: 25, milk: 180, cane_sugar: 20 }],

  // ---------------- CENTRAL ----------------
  ["poha_jalebi", "Poha jalebi (Indore)", ["central"], B, "vegetarian", false, { rice: 50, onions: 30, groundnuts: 10, wheat: 20, cane_sugar: 25, soybean_oil: 15 }],
  ["bhutte_ka_kees", "Bhutte ka kees", ["central"], S, "vegetarian", true, { maize: 120, milk: 60, soybean_oil: 10 }],
  ["dal_bafla", "Dal bafla", ["central"], M, "vegetarian", true, { wheat: 120, other_pulses: 50, milk: 20, soybean_oil: 25 }],
  ["chila_cg", "Chila with chutney (Chhattisgarh)", ["central"], B, "vegan", true, { rice: 70, tomatoes: 30, soybean_oil: 8 }],
  ["sabudana_vada", "Sabudana vada (3)", ["central", "west"], S, "vegetarian", false, { cassava: 60, potatoes: 60, groundnuts: 20, soybean_oil: 20 }],
  ["mawa_bati", "Mawa bati (2)", ["central"], SW, "vegetarian", true, { milk: 180, wheat: 10, cane_sugar: 40, soybean_oil: 12 }],

  // ---------------- ALL-INDIA extras ----------------
  ["veg_fried_rice", "Veg fried rice (Indo-Chinese)", ["all"], M, "vegan", false, { rice: 90, vegetables: 120, soybean_oil: 12 }],
  ["veg_hakka_noodles", "Veg Hakka noodles", ["all"], M, "vegan", false, { wheat: 80, vegetables: 120, soybean_oil: 15 }],
  ["chilli_chicken", "Chilli chicken", ["all"], M, "non_veg", false, { poultry: 150, vegetables: 60, wheat: 15, soybean_oil: 15 }],
  ["gobi_manchurian", "Gobi manchurian", ["all"], S, "vegan", false, { vegetables: 150, wheat: 25, soybean_oil: 20 }],
  ["egg_fried_rice", "Egg fried rice", ["all"], M, "eggetarian", false, { rice: 90, eggs: 100, vegetables: 60, soybean_oil: 12 }],
  ["omelette_toast", "Masala omelette with 2 toast", ["all"], B, "eggetarian", false, { eggs: 100, wheat: 60, onions: 20, soybean_oil: 6 }],
  ["boiled_eggs", "Boiled eggs (2)", ["all"], B, "eggetarian", false, { eggs: 100 }],
  ["veg_sandwich", "Veg sandwich", ["all"], B, "vegetarian", false, { wheat: 60, vegetables: 60, potatoes: 40, milk: 10 }],
  ["paneer_tikka", "Paneer tikka (6 pieces)", ["all"], S, "vegetarian", false, { paneer: 120, vegetables: 60, milk: 30, soybean_oil: 5 }],
  ["pakora", "Pakora / bhajiya (1 plate)", ["all"], S, "vegan", false, { other_pulses: 40, onions: 60, potatoes: 40, soybean_oil: 25 }],
  ["maggi", "Instant noodles (1 pack)", ["all"], S, "vegan", false, { wheat: 60, palm_oil: 12, vegetables: 20 }],
  ["sprouts_chaat", "Sprouts chaat", ["all"], S, "vegan", false, { other_pulses: 60, tomatoes: 30, onions: 20 }],
  ["fruit_chaat", "Fruit chaat", ["all"], S, "vegan", true, { other_fruit: 150, bananas: 50 }],
  ["veg_pulao_raita", "Veg pulao with raita", ["all"], M, "vegetarian", false, { rice: 90, vegetables: 100, milk: 100, soybean_oil: 10 }],
  ["mess_thali_nonveg", "Hostel mess thali with chicken", ["all"], M, "non_veg", false, { wheat: 80, rice: 70, other_pulses: 30, poultry: 80, vegetables: 100, soybean_oil: 12 }],
  ["mess_thali_egg", "Hostel mess thali with egg curry", ["all"], M, "eggetarian", false, { wheat: 80, rice: 70, other_pulses: 30, eggs: 100, vegetables: 100, soybean_oil: 12 }],
  ["cold_coffee", "Cold coffee (1 glass)", ["all"], D, "vegetarian", true, { milk: 200, coffee: 8, cane_sugar: 20 }],
  ["nimbu_pani", "Nimbu pani (1 glass)", ["all"], D, "vegan", true, { cane_sugar: 20, other_fruit: 30 }],
  ["sugarcane_juice", "Sugarcane juice (1 glass)", ["all"], D, "vegan", true, { cane_sugar: 40 }],
  ["badam_milk", "Badam milk (1 glass)", ["all"], D, "vegetarian", true, { milk: 250, nuts: 10, cane_sugar: 15 }],
];

/** Indian dishes that already existed and which cuisine they belong to (others stay "all"). */
export const BASE_DISH_REGIONS = {
  south_meals: ["south"], idli_sambar: ["south"], masala_dosa: ["south"], upma: ["south"], filter_coffee: ["south"],
  chole_bhature: ["north"], rajma_chawal: ["north"], aloo_paratha: ["north"], paneer_roti: ["north"],
  fish_curry_rice: ["east", "south", "west"], poha: ["west", "central"], anda_bhurji: ["west", "north"],
  millet_roti: ["west", "south", "central"], pork: ["northeast", "west"], beef: ["south", "northeast"],
};
