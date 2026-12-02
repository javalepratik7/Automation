// Company logo with an initials fallback when the image is missing or broken.
import { useState } from 'react';
import { colorFor, initials } from '../../utils/format.js';

export function CompanyLogo({ src, name, size = 48 }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };

  if (!src || broken) {
    return (
      <div className="logo logo--fallback" style={{ ...style, background: colorFor(name) }} aria-hidden="true">
        {initials(name)}
      </div>
    );
  }
  return (
    <div className="logo" style={style}>
      <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
    </div>
  );
}
