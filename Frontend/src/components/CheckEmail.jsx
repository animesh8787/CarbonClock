import { useState } from 'react';
import { useLocation, Link, Navigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import Aurora from './AuroraLazy';
import brandLogo from '../assets/logo1.png';
import AuthTopBar from './AuthTopBar';
import { spotlightMove } from '../utils/spotlight';
import { authApi } from '../api';

export default function CheckEmail() {
  const location = useLocation();
  const email = location.state?.email;
  const emailSent = location.state?.emailSent !== false;
  const [resending, setResending] = useState(false);

  if (!email) return <Navigate to="/SignUp" replace />;

  const resend = async () => {
    setResending(true);
    try {
      await authApi.resendVerification(email);
      toast.success('Verification email sent again — check your inbox.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="login-page">
      <div className='bg1-container'>
        <Aurora colorStops={["#364320", "#556e2e", "#8aa550"]} blend={0.5} amplitude={1} speed={1} />
      </div>

      <AuthTopBar />

      <div className="login-container">
        <Link to="/" className="login-brand" aria-label="Back to home">
          <div className="brand-icon brand-icon--img">
            <img src={brandLogo} alt="CarbonClock" />
          </div>
          <h1 className="brand-title">CarbonClock</h1>
        </Link>

        <div className="login-card spotlight" onMouseMove={spotlightMove}>
          <h2 className="login-heading">Check your email</h2>
          <p className="login-subheading">
            We sent a verification link to<br /><strong>{email}</strong>
          </p>

          {!emailSent && (
            <div className="login-message login-message--error">
              We couldn't deliver the email just now. Your account was created — click
              "Resend" below, or ask your administrator to check the mail configuration.
            </div>
          )}

          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', textAlign: 'center', margin: '20px 0' }}>
            Click the link in that email to verify your account and sign in. If you don't see it,
            check your spam folder — or request a new one below.
          </p>

          <button className="submit-button" onClick={resend} disabled={resending}>
            {resending ? 'Sending…' : 'Resend verification email'}
          </button>

          <p className="login-footer">
            Already verified? <Link to="/login" className="login-link">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
