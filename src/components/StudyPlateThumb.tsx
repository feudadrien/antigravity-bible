import React, { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (resource.imageSrc) {
      setUrl(resource.imageSrc);
      return;
    }
    if (!resource.hasImage && !resource.mediaKey) {
      setUrl(null);
      return;
    }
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
  }, [resource.id, resource.imageSrc, resource.mediaKey, resource.hasImage, resource.updatedAt]);

  if (url) {
    const cls =
      variant === 'row'
        ? 'sres-row-thumb'
        : variant === 'gallery'
          ? 'sres-gallery-thumb'
          : 'sres-mini-thumb';
    return <img src={url} alt="" className={cls} loading="lazy" />;
  }

  if (variant === 'row') return null;

  return (
    <span className={variant === 'gallery' ? 'sres-gallery-icon' : 'sres-mini-icon'}>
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
