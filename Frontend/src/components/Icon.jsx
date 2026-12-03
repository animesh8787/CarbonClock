import {
  Award, BadgeCheck, BatteryCharging, Beef, Bike, Bug, Bus, BusFront, Calculator, CalendarDays, Camera, Car, CarFront,
  CarTaxiFront, ChartColumn, Check, CircleAlert, CircleCheck, Clock, Coffee, CookingPot, Crown, Egg, Fish, Flame,
  Footprints, Fuel, Gift, Globe, Hand, Handshake, Heart, Hourglass, Info, Leaf, Lightbulb, Link2, LockKeyhole, LogOut,
  Mail, MapPin, Medal, MessageSquare, Microscope, Milk, Package, PartyPopper, Play, Power, Receipt, Settings, ShoppingBag,
  Smartphone, Sparkles, Sprout, Square, Star, Store, Target, Ticket, Timer, TrainFront, TreePine, TrendingUp, Trophy,
  UserRound, Users, Utensils, Wallet, Wheat, X, Zap, Wind, CloudCog, Bolt, Recycle, Droplets, Salad, Soup, ScanLine,
  Undo2, Banknote, TriangleAlert,
  AirVent, Fan, Refrigerator, WashingMachine, Tv, Laptop, ShowerHead, Microwave, Search, MapPinned, ChartLine,
  ChartNoAxesColumn, Layers, UserX, UserCheck, ShieldAlert, ScrollText, SlidersHorizontal, Sun, Plug, Shirt, House,
  Plus, Minus, ArrowUpRight, ArrowDownRight, Thermometer, Snowflake, Moon,
} from "lucide-react";
import { AutoRickshaw, ERickshaw, LpgCylinder, Metro, Thali, PressureCooker } from "./IndiaIcons";

/**
 * One icon system for the whole app (lucide, MIT licence): consistent 1.75 px
 * line icons instead of platform emoji, which render differently on every
 * phone and look informal. Icons are decorative by default (aria-hidden);
 * pass `label` when an icon stands alone and needs a name for screen readers.
 */
export const ICONS = {
  // carbon domains
  transportation: Bus, electricity: Zap, cooking_fuel: PressureCooker, food: Thali, consumption: ShoppingBag,
  // transport modes
  petrol_car: Car, diesel_car: CarFront, cng_car: Fuel, two_wheeler: Bike, auto_rickshaw: AutoRickshaw,
  public_transit: BusFront, rail_metro: Metro, shared_ride: Users, electric_vehicle: BatteryCharging, walk_cycle: Footprints,
  e_rickshaw: ERickshaw, electric_two_wheeler: Zap, thali: Thali, pressure_cooker: PressureCooker, metro: Metro,
  // appliances (electricity estimator)
  ac: AirVent, fan: Fan, cooler: Snowflake, fridge: Refrigerator, washer: WashingMachine, tv: Tv, laptop: Laptop,
  geyser: ShowerHead, microwave: Microwave, light: Lightbulb, iron: Thermometer, pump: Droplets, induction: CookingPot,
  // ui
  search: Search, region: MapPinned, line: ChartLine, bars: ChartNoAxesColumn, layers: Layers, suspend: UserX,
  unsuspend: UserCheck, risk: ShieldAlert, audit: ScrollText, sliders: SlidersHorizontal, sun: Sun, plug: Plug,
  clothing: Shirt, moon: Moon, home: House, plus: Plus, minus: Minus, up: ArrowUpRight, down: ArrowDownRight,
  // cooking
  lpg_cylinder: LpgCylinder, png: Flame,
  // diets
  all: Utensils, vegan: Sprout, vegetarian: Salad, eggetarian: Egg, non_veg: Beef, jain: Leaf,
  // general
  ticket: Ticket, bill: Receipt, camera: Camera, scan: ScanLine, location: MapPin, lock: LockKeyhole, wallet: Wallet,
  gift: Gift, pay: Banknote, earn: CircleCheck, adjust: Settings, refund: Undo2, insights: Sparkles, circles: Users,
  leaderboard: Trophy, profile: UserRound, mail: Mail, admin: ChartColumn, globe: Globe, power: Power, logout: LogOut,
  hourglass: Hourglass, flame: Flame, sprout: Sprout, tree: TreePine, medal: Medal, award: Award, crown: Crown, trend: TrendingUp,
  handshake: Handshake, check: Check, close: X, warn: TriangleAlert, info: Info, alert: CircleAlert, idea: Lightbulb,
  bug: Bug, heart: Heart, chat: MessageSquare, star: Star, play: Play, stop: Square, clock: Clock, timer: Timer,
  lab: Microscope, party: PartyPopper, phone: Smartphone, verified: BadgeCheck, target: Target, calendar: CalendarDays,
  link: Link2, calc: Calculator, leaf: Leaf, store: Store, package: Package, hand: Hand, coffee: Coffee, milk: Milk,
  wheat: Wheat, fish: Fish, pot: CookingPot, wind: Wind, cloud: CloudCog, bolt: Bolt, recycle: Recycle, water: Droplets,
  soup: Soup,
};

/** Emoji still sent by older API responses (challenges, AI tips) -> icon. */
const EMOJI = {
  "🚌": "transportation", "🚗": "petrol_car", "⚡": "electricity", "🔥": "cooking_fuel", "🥗": "vegetarian",
  "🍽️": "food", "🍽": "food", "📦": "package", "🌱": "sprout", "🌿": "leaf", "🌳": "tree", "🌍": "globe",
  "📊": "admin", "📈": "trend", "⏳": "hourglass", "🔗": "link", "✅": "earn", "📅": "calendar", "🤝": "handshake",
  "🧮": "calc", "✨": "insights", "🏅": "medal", "🏆": "leaderboard", "💡": "idea", "♻️": "recycle", "💧": "water",
  "🔋": "electric_vehicle", "🚆": "rail_metro", "🚶": "walk_cycle", "🛵": "two_wheeler", "🎯": "target", "🗑️": "recycle", "🗑": "recycle",
};

export default function Icon({ name, emoji, size = 18, label, className = "", strokeWidth = 1.75, ...rest }) {
  const Cmp = ICONS[name] || ICONS[EMOJI[emoji] || EMOJI[String(emoji || "").replace("️", "")]] || Sparkles;
  return (
    <Cmp
      size={size}
      strokeWidth={strokeWidth}
      className={`ic ${className}`.trim()}
      data-icon={ICONS[name] ? name : undefined}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      focusable="false"
      {...rest}
    />
  );
}

/** Rounded tinted tile holding an icon — the replacement for emoji "badges". */
export function IconTile({ name, emoji, size = 20, tone = "lime", className = "" }) {
  return (
    <span className={`ic-tile ic-tile--${tone} ${className}`.trim()} aria-hidden="true">
      <Icon name={name} emoji={emoji} size={size} />
    </span>
  );
}
