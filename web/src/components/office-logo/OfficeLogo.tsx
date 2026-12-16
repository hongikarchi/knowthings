import './OfficeLogo.css';

/** The office's mark, from the design system's brand pictures: the dark one, or the white one in the dark theme. */
export function OfficeLogo() {
  return (
    <span className="kt-logo" role="img" aria-label="삶것">
      <img className="kt-logo__ink" src="/images/brand/mark-ink.png" alt="" />
      <img className="kt-logo__white" src="/images/brand/mark-white.png" alt="" />
    </span>
  );
}
