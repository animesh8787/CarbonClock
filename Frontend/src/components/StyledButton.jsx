import styled from 'styled-components';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const StyledButton = () => {
  const { isAuthed } = useAuth();
  const destination = isAuthed ? "/dashboard" : "/login";
  const label = isAuthed ? "DASHBOARD" : "SIGN IN"; // spacing via CSS letter-spacing, so screen readers read words

  return (
    <StyledWrapper>
      <Link to={destination} className='remove-line' aria-label={isAuthed ? "Go to dashboard" : "Sign in"}>
      <span className="animated-button">
        <svg xmlns="http://www.w3.org/2000/svg" className="arr-2" viewBox="0 0 24 24">
          <path d="M16.1716 10.9999L10.8076 5.63589L12.2218 4.22168L20 11.9999L12.2218 19.778L10.8076 18.3638L16.1716 12.9999H4V10.9999H16.1716Z" />
        </svg>
        <span className="text">{label}</span>
        <span className="circle" />
        <svg xmlns="http://www.w3.org/2000/svg" className="arr-1" viewBox="0 0 24 24">
          <path d="M16.1716 10.9999L10.8076 5.63589L12.2218 4.22168L20 11.9999L12.2218 19.778L10.8076 18.3638L16.1716 12.9999H4V10.9999H16.1716Z" />
        </svg>
      </span>
      </Link>
    </StyledWrapper>
  );
}

const StyledWrapper = styled.div`
  .animated-button {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 16px 36px;
    border: 4px solid;
    border-color: transparent;
    font-size: 16px;
    background-color: transparent; /* Fixed empty property */
    border-radius: 100px;
    font-weight: 600;
    white-space: nowrap; /* never wrap one letter per line on narrow phones */
    letter-spacing: 0.28em;
    flex-shrink: 0;
    color: #cdd3ad; /* Olive green text */
    box-shadow: 0 0 0 2px #cdd3ad; /* Olive green border */
    cursor: pointer;
    overflow: hidden;
    transition: all 0.6s cubic-bezier(0.23, 1, 0.32, 1);

    /* narrow phones: same button, tighter, so the nav never scrolls sideways */
    @media (max-width: 480px) {
      padding: 11px 40px 11px 18px; /* room for the arrow so it never sits on the text */
      font-size: 13px;
      letter-spacing: 0.16em;
      border-width: 3px;
    }
  }

  .animated-button svg {
    position: absolute;
    width: 24px;
    fill: #cdd3ad; /* Olive green arrows */
    z-index: 9;
    transition: all 0.8s cubic-bezier(0.23, 1, 0.32, 1);
  }

  .animated-button .arr-1 {
    right: 16px;
  }

  @media (max-width: 480px) {
    .animated-button svg { width: 18px; }
    .animated-button .arr-1 { right: 12px; }
    .animated-button .text { transform: none; }
  }

  .animated-button .arr-2 {
    left: -25%;
  }

  .animated-button .circle {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 20px;
    height: 20px;
    background-color: #b9d46a; /* Darker olive green fill */
    border-radius: 50%;
    opacity: 0;
    transition: all 0.8s cubic-bezier(0.23, 1, 0.32, 1);
  }

  .animated-button .text {
    position: relative;
    z-index: 1;
    transform: translateX(-12px);
    transition: all 0.8s cubic-bezier(0.23, 1, 0.32, 1);
  }

  .animated-button:hover {
    box-shadow: 0 0 0 12px transparent;
    color: #1e280d; /* White text on hover */
    border-radius: 12px;
  }

  .animated-button:hover .arr-1 {
    right: -25%;
  }

  .animated-button:hover .arr-2 {
    left: 16px;
  }

  .animated-button:hover .text {
    transform: translateX(12px);
  }

  .animated-button:hover svg {
    fill: #1e280d; /* White arrows on hover */
  }

  .animated-button:active {
    scale: 0.95;
    box-shadow: 0 0 0 4px #cdd3ad;
  }

  .animated-button:hover .circle {
    width: 220px;
    height: 220px;
    opacity: 1;
  }`;

export default StyledButton;
