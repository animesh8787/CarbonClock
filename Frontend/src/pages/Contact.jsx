import { useState } from "react";
import Icon, { IconTile } from "../components/Icon";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { contactApi } from "../api";
import SiteNav from "../components/SiteNav";
import Footer from "../components/Footer";
import { spotlightMove } from "../utils/spotlight";
import "../styles/Contact.css";

const CATEGORIES = [
  { id: "general", label: "General Enquiry", description: "Questions about CarbonClock" },
  { id: "support", label: "Technical Support", description: "Something isn't working" },
  { id: "partnership", label: "Partnership", description: "Collaborate with us" },
  { id: "feedback", label: "Feedback", description: "Ideas and suggestions" },
  { id: "methodology", label: "Methodology", description: "Our emission factors and sources" },
];

export default function Contact() {
  const [category, setCategory] = useState("general");
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [status, setStatus] = useState("idle");

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.message) {
      toast.error("Name, email, and message are required.");
      return;
    }
    setStatus("submitting");
    try {
      const chosen = CATEGORIES.find((c) => c.id === category);
      await contactApi.submit({
        ...form,
        subject: `[${chosen?.label || "General"}] ${form.subject}`.trim(),
      });
      setStatus("sent");
      setForm({ name: "", email: "", subject: "", message: "" });
      toast.success("Message sent — we'll be in touch.");
    } catch (err) {
      setStatus("error");
      toast.error(err.message);
    }
  };

  return (
    <div className="contact-page">
      <SiteNav />

      <div className="contact-shell">
        <section className="contact-hero">
          <p className="contact-eyebrow">Contact</p>
          <h1 className="contact-title">
            Let's Build a <span>Greener Future</span> Together
          </h1>
          <p className="contact-sub">
            Have questions, ideas, or want to collaborate? Whether it's about how we
            calculate emissions, a bug you've hit, or a partnership — we read every message.
          </p>
        </section>

        <section className="contact-grid">
          <aside className="contact-info">
            <h3 className="contact-info-heading">Get in Touch</h3>

            <div className="contact-info-card spotlight" onMouseMove={spotlightMove}>
              <IconTile name="mail" size={20} className="contact-info-icon" />
              <div>
                <h4>Email</h4>
                <p>teamcarbonclock@gmail.com</p>
              </div>
            </div>

            <div className="contact-info-card spotlight" onMouseMove={spotlightMove}>
              <IconTile name="location" size={20} className="contact-info-icon" />
              <div>
                <h4>Location</h4>
                <p>Thapar Institute of Engineering &amp; Technology<br />Patiala, Punjab</p>
              </div>
            </div>

            <div className="contact-info-card spotlight" onMouseMove={spotlightMove}>
              <IconTile name="clock" size={20} className="contact-info-icon" />
              <div>
                <h4>Response Time</h4>
                <p>Typically 24–48 hours</p>
              </div>
            </div>

            <div className="contact-info-card spotlight" onMouseMove={spotlightMove}>
              <IconTile name="lab" size={20} className="contact-info-icon" />
              <div>
                <h4>Our Methodology</h4>
                <p>Emission factors from DEFRA 2024, CEA India, and Poore &amp; Nemecek (2018).</p>
              </div>
            </div>
          </aside>

          <form className="contact-form spotlight" onMouseMove={spotlightMove} onSubmit={handleSubmit}>
            <h3 className="contact-form-heading">Send Us a Message</h3>

            {status === "sent" && (
              <div className="contact-success">
                Thanks — your message has been received. We'll reply within 24–48 hours.
              </div>
            )}

            <span className="contact-field-label">What is this about?</span>
            <div className="category-group" role="radiogroup" aria-label="What is this about?">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={category === c.id}
                  title={c.description}
                  className={`category-card${category === c.id ? " is-selected" : ""}`}
                  onClick={() => setCategory(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="contact-row">
              <div className="contact-field">
                <label htmlFor="contact-name">Full Name</label>
                <input id="contact-name" name="name" placeholder="Your name"
                  value={form.name} onChange={handleChange} maxLength={100} required />
              </div>
              <div className="contact-field">
                <label htmlFor="contact-email">Email</label>
                <input id="contact-email" name="email" type="email" placeholder="you@email.com"
                  value={form.email} onChange={handleChange} required />
              </div>
            </div>

            <div className="contact-field">
              <label htmlFor="contact-subject">Subject</label>
              <input id="contact-subject" name="subject" placeholder="What's this about?"
                value={form.subject} onChange={handleChange} maxLength={150} />
            </div>

            <div className="contact-field">
              <label htmlFor="contact-message">Message</label>
              <textarea id="contact-message" name="message" rows="6"
                placeholder="Tell us how we can help..." value={form.message}
                onChange={handleChange} maxLength={5000} required />
              <span className="contact-counter">{form.message.length} / 5000</span>
            </div>

            <button type="submit" className="contact-submit" disabled={status === "submitting"}>
              {status === "submitting" ? "Sending…" : "Send Message"}
            </button>
          </form>
        </section>

        <section className="contact-cta">
          <h2>Every conversation can create an impact.</h2>
          <p>Start tracking your footprint and swapping skills with people you trust.</p>
          <Link to="/SignUp" className="contact-cta-btn">Explore CarbonClock</Link>
        </section>
      </div>

      <Footer />
    </div>
  );
}
