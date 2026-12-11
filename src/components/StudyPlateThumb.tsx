import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, Compass, Frame, Layers } from 'lucide-react';
import type { CuratedStudyResource } from '../data/types';
import { loadStudyPlateImageUrl } from '../services/sharedStudyPlateStore';

interface StudyPlateThumbProps {
  resource: CuratedStudyResource;
  variant?: 'mini' | 'row' | 'gallery';
}

export const StudyPlateThumb: React.FC<StudyPlateThumbProps> = ({
  resource,
  variant = 'mini',
}) => {
  const [url, setUrl] = useState<string | null>(resource.imageSrc || null);
  const [inView, setInView] = useState<boolean>(
    () => Boolean(resource.imageSrc) || typeof IntersectionObserver === 'undefined',
  );
  const placeholderRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (resource.imageSrc || inView) return;
    if (!resource.hasImage && !resource.mediaKey) return;
    const node = placeholderRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [resource.imageSrc, resource.hasImage, resource.mediaKey, inView]);

  useEffect(() => {
    if (resource.imageSrc) {
      setUrl(resource.imageSrc);
      return;
    }
    if (!resource.hasImage && !resource.mediaKey) {
      setUrl(null);
      return;
    }
    if (!inView) return;
    let active = true;
    let objectUrl: string | null = null;
    void loadStudyPlateImageUrl(resource).then((resolved) => {
      if (!active) {
        if (resolved?.startsWith('blob:')) URL.revokeObjectURL(resolved);
        return;
      }
      if (resolved?.startsWith('blob:')) objectUrl = resolved;
      setUrl(resolved);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [resource.id, resource.imageSrc, resource.mediaKey, resource.hasImage, resource.updatedAt, inView]);

  if (url) {
    const cls =
      variant === 'row'
        ? 'sres-row-thumb'
        : variant === 'gallery'
          ? 'sres-gallery-thumb'
          : 'sres-mini-thumb';
    return <img src={url} alt="" className={cls} loading="lazy" />;
  }

  if (variant === 'row') {
    if (!resource.hasImage && !resource.mediaKey) return null;
    return <span ref={placeholderRef} className="sres-row-thumb" aria-hidden="true" />;
  }

  return (
    <span
      ref={placeholderRef}
      className={variant === 'gallery' ? 'sres-gallery-icon' : 'sres-mini-icon'}
      aria-hidden="true"
    >
      {resource.category === 'map' ? (
        <Compass size={variant === 'gallery' ? 24 : 16} />
      ) : resource.category === 'diagram' ? (
        <Layers size={variant === 'gallery' ? 24 : 16} />
      ) : resource.category === 'illustration' ? (
        <Frame size={variant === 'gallery' ? 24 : 16} />
      ) : (
        <BarChart3 size={variant === 'gallery' ? 24 : 16} />
      )}
    </span>
  );
};
