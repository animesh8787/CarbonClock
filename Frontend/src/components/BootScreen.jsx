import brandLogo from "../assets/logo1.png";

/** Branded full-screen loader (cold start + lazy route chunks). */
export default function BootScreen() {
  return (
    <div className="cc-root">
      <div className="orb orb-1" />
      <div className="orb orb-2" />
      <div className="app-boot">
        <div className="app-boot-mark"><img src={brandLogo} alt="CarbonClock" /></div>
        <p className="app-boot-word">CarbonClock</p>
        <div className="app-boot-track"><div className="app-boot-bar" /></div>
      </div>
    </div>
  );
}
