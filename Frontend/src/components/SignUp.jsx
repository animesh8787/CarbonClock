import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import Aurora from './AuroraLazy';
import brandLogo from '../assets/logo1.png';
import AuthTopBar from './AuthTopBar';
import PasswordStrength from './PasswordStrength';
import { validatePassword } from '../utils/passwordPolicy';
import { spotlightMove } from '../utils/spotlight';
import { useAuth } from '../context/AuthContext';
import { REGIONS } from '../utils/regions';

function SignUp() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [region, setRegion] = useState('IN-PB');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);

  const { register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);

    if (!firstName || !lastName || !email || !password) {
      setMessage({ type: 'error', text: 'Please fill in all fields.' });
      return;
    }
    const pw = validatePassword(password);
    if (!pw.valid) {
      setMessage({ type: 'error', text: pw.message });
      return;
    }

    setLoading(true);
    try {
      const result = await register({ firstName, lastName, email, password, region });
      toast.success('Account created — check your email to verify.');
      navigate('/check-email', { replace: true, state: { email: result.email || email, emailSent: result.emailSent !== false } });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const togglePasswordVisibility = () => setShowPassword((prev) => !prev);

  return (
    <div className="signup-page">
      <div className='bg1-container'>
        <Aurora colorStops={["#364320", "#556e2e", "#8aa550"]} blend={0.5} amplitude={1} speed={1} />
      </div>

      <AuthTopBar />

      <div className="signup-container">
        <Link to="/" className="signup-brand" aria-label="Back to home">
          <div className="brand-icon brand-icon--img">
            <img src={brandLogo} alt="CarbonClock" />
          </div>
          <h1 className="brand-title">CarbonClock</h1>
          <p className="brand-subtitle">Sustainable Time Bank with Carbon Tracking</p>
        </Link>

        <div className="signup-card spotlight" onMouseMove={spotlightMove}>
          <h2 className="signup-heading">Create Account</h2>
          <p className="signup-subheading">Join the movement for a greener future</p>

          {message && (
            <div className={`signup-message signup-message--${message.type}`}>{message.text}</div>
          )}

          <form onSubmit={handleSubmit} className="signup-form">
            <div className="name-row">
              <div className="form-group">
                <label htmlFor="firstName" className="form-label">First Name</label>
                <div className="input-wrapper">
                  <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <input id="firstName" type="text" className="form-input form-input--with-icon"
                    placeholder="First Name" value={firstName}
                    onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" maxLength={50} />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="lastName" className="form-label">Last Name</label>
                <div className="input-wrapper">
                  <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <input id="lastName" type="text" className="form-input form-input--with-icon"
                    placeholder="Last Name" value={lastName}
                    onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" maxLength={50} />
                </div>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="email" className="form-label">Email</label>
              <div className="input-wrapper">
                <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
                <input id="email" type="email" className="form-input form-input--with-icon"
                  placeholder="you@email.com" value={email}
                  onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="password" className="form-label">Password</label>
              <div className="input-wrapper">
                <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input id="password" type={showPassword ? 'text' : 'password'}
                  className="form-input form-input--with-icon" placeholder="8+ characters, mixed case, a number & symbol"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password" />
                <button type="button" className="password-toggle" onClick={togglePasswordVisibility} aria-label="Toggle password visibility">
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <PasswordStrength password={password} />
            </div>

            <div className="form-group">
              <label htmlFor="region" className="form-label">Region</label>
              <p className="form-hint">Used to apply the correct electricity grid mix to your carbon estimates.</p>
              <select id="region" className="form-input" value={region} onChange={(e) => setRegion(e.target.value)}>
                {REGIONS.map((r) => (
                  <option key={r.key} value={r.key}>{r.label}</option>
                ))}
              </select>
            </div>

            <button type="submit" className="submit-button" disabled={loading}>
              {loading ? 'Creating account…' : 'Create Account'}
            </button>
          </form>

          <p className="signup-footer">
            Already have an account? <Link to="/login" className="signup-link">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default SignUp;
