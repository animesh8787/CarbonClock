import { Link, useLocation } from "react-router-dom";
import logo from "../assets/logo.png";
import StyledButton from './StyledButton';
import PillNav from './PillNav';
import navLogo from "../assets/navMark.png";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../context/AuthContext";

/**
 * The site's top nav bar, extracted from Header so it can be reused on pages
 * that aren't the landing page (e.g. Contact) without also pulling in the
 * full hero banner. Header.jsx composes this + HeroSection for the home page.
 */
function SiteNav() {
  const { isAuthed } = useAuth();
  const location = useLocation();

  return (
    <header className="header-div">
      <div className="logo-container">
        <Link to="/home">
          <img src={logo} alt="CarbonClock Logo" className="logo-img" />
        </Link>
      </div>

      <PillNav
        logo={navLogo}
        logoAlt="CarbonClock Logo"
        items={[
          { label: 'Home', href: '/' },
          { label: 'Calculator', href: '/calculator' },
          { label: 'LeaderBoard', href: '/leaderboard' },
          { label: 'AI Insights', href: '/insights' },
          { label: 'Contact Us', href: '/contact' },
        ]}
        activeHref={location.pathname}
        className="custom-nav"
        ease="power2.easeOut"
        baseColor="#cdd3ad"
        pillColor="#2a3217"
        hoveredPillTextColor="#1e280d"
        pillTextColor="#f4f5ec"
        theme="color"
        initialLoadAnimation={true}
      />

      {/* Exactly ONE primary action, and one secondary - never two buttons
          pointing at the same place. Logged out: "Start Tracking" (sign up)
          is primary, "Sign In" is the secondary animated pill. Logged in:
          the animated pill becomes the single Dashboard entry point, so the
          duplicate "Go to Dashboard" + "DASHBOARD" pair is gone. */}
      <div className="header-actions">
        {!isAuthed && (
          <Link to="/SignUp" className="cc-btn cc-btn--hero">
            Start Tracking
            <ArrowRight size={18} />
          </Link>
        )}
        <StyledButton />
      </div>
    </header>
  );
}

export default SiteNav;
