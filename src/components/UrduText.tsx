import React from 'react';

interface UrduTextProps {
  children: React.ReactNode;
  className?: string;
  as?: 'p' | 'span' | 'div';
}

/**
 * Renders Urdu script with proper RTL direction, lang="ur",
 * and Noto Nastaliq Urdu typography with generous vertical breathing room.
 */
export function UrduText({ children, className = '', as: Component = 'span' }: UrduTextProps) {
  return (
    <Component dir="rtl" lang="ur" className={`font-urdu inline-block ${className}`}>
      {children}
    </Component>
  );
}
