import React from 'react';

interface LogoProps {
  className?: string;
  height?: number;
  variant?: 'default' | 'light';
}

const XBET_LOGO = '/assets/aistudio/xbet-logo.webp';

export const Logo: React.FC<LogoProps> = ({ className = '', height = 36, variant = 'default' }) => {
  return (
    <img
      src={XBET_LOGO}
      alt="xBet"
      draggable={false}
      style={{
        height: className ? undefined : `${height}px`,
        filter: variant === 'light' ? 'brightness(0) invert(1)' : undefined
      }}
      className={className || 'w-auto object-contain max-w-[38vw] sm:max-w-56'}
    />
  );
};
