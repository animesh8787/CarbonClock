import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import Aurora from './AuroraLazy';
import brandLogo from '../assets/logo1.png';
import AuthTopBar from './AuthTopBar';
import { spotlightMove } from '../utils/spotlight';
import { authApi } from '../api';
import { useAuth } from '../context/AuthContext';

// One request per link even if the effect runs twice (React StrictMode,
// fast re-render): both runs share the same promise.
const inflight = new Map();
const verifyOnce = (token) => {
  if (!inflight.has(token)) inflight.set(token, authApi.verifyEmail(token));
  return inflight.get(token);
};

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [status, setStatus] = useState('verifying'); // verifying | success | error
  const [message, setMessage] = useState('');
  const { establishSession } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('No verification token found in the link.');
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await verifyOnce(token);
        if (cancelled) return;
        if (res?.alreadyVerified) {
          toast.success('Your email is already verified - please sign in.');
          navigate('/login', { replace: true });
          return;
        }
        if (res?.choosePassword) {
          // this address was signed up for more than once before it was
          // confirmed, so the person who opened the inbox picks the password
          toast.success('Email verified — now choose your password.');
          navigate(`/reset-password?token=${encodeURIComponent(res.resetToken)}&new=1`, { replace: true });
          return;
        }
        const { token: jwt, user } = res;
        establishSession(jwt, user);
        setStatus('success');
        toast.success('Email verified — welcome!');
        setTimeout(() => navigate('/dashboard', { replace: true }), 1200);
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setMessage(err.message);
      }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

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

        <div className="login-card spotlight" style={{ textAlign: 'center' }} onMouseMove={spotlightMove}>
          {status === 'verifying' && (
            <>
              <h2 className="login-heading">Verifying your email…</h2>
              <p className="login-subheading">This will just take a second.</p>
            </>
          )}
          {status === 'success' && (
            <>
              <h2 className="login-heading">Email verified</h2>
              <p className="login-subheading">Taking you to your dashboard…</p>
            </>
          )}
          {status === 'error' && (
            <>
              <h2 className="login-heading">Verification failed</h2>
              <div className="login-message login-message--error">{message}</div>
              <p className="login-footer" style={{ marginTop: 16 }}>
                <Link to="/login" className="login-link">Back to sign in</Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
