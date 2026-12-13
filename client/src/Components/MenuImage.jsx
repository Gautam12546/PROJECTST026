import React, { useEffect, useState } from 'react';
import { getOptimizedImageUrl, IMAGE_PLACEHOLDER_SRC } from '../utils/imageUrl';

function MenuImage({ src, alt = '', className = '', onClick }) {
  const [hasError, setHasError] = useState(false);
  const optimizedSrc = getOptimizedImageUrl(src);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const effectiveSrc = !hasError && optimizedSrc ? optimizedSrc : IMAGE_PLACEHOLDER_SRC;

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      className={className}
      onClick={onClick}
      onError={() => setHasError(true)}
    />
  );
}

export default MenuImage;
