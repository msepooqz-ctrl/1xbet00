import React from 'react';
import { PaymentMethodId } from '../types';

interface PaymentBadgeProps {
  id: PaymentMethodId;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'badge' | 'wide';
}

export const PaymentBadge: React.FC<PaymentBadgeProps> = ({ id, size = 'md', variant = 'badge' }) => {
  if (variant === 'wide') {
    switch (id) {
      case 'vodafone':
        return (
          <svg viewBox="0 0 180 48" className="h-full w-full max-w-[140px]" aria-hidden="true">
            <circle cx="26" cy="24" r="18" fill="#e60000" />
            <path
              d="M28.5 11.5c-6.8 1.2-11.5 7-11.5 13.8 0 5.6 3.8 9.2 8.8 9.2s8.5-3.4 8.5-8.2c0-4.3-3-7.2-6.9-7.2-1.7 0-3.1.6-4 1.5.2-3.5 2.4-6.4 5.1-9.1z"
              fill="#ffffff"
            />
            <text
              x="52"
              y="26"
              fill="#e60000"
              fontFamily="Cairo, sans-serif"
              fontWeight="900"
              fontSize="18"
            >
              vodafone
            </text>
            <text
              x="52"
              y="40"
              fill="#222222"
              fontFamily="Cairo, sans-serif"
              fontWeight="800"
              fontSize="12"
              letterSpacing="1.5"
            >
              cash
            </text>
          </svg>
        );
      case 'etisalat':
        return (
          <svg viewBox="0 0 180 48" className="h-full w-full max-w-[140px]" aria-hidden="true">
            <rect x="6" y="6" width="36" height="36" rx="8" fill="#5fa318" />
            <text
              x="24"
              y="32"
              textAnchor="middle"
              fill="#ffffff"
              fontFamily="Cairo, sans-serif"
              fontWeight="900"
              fontSize="22"
            >
              e&amp;
            </text>
            <text
              x="52"
              y="26"
              fill="#4b8810"
              fontFamily="Cairo, sans-serif"
              fontWeight="900"
              fontSize="17"
            >
              etisalat
            </text>
            <text
              x="52"
              y="40"
              fill="#111111"
              fontFamily="Cairo, sans-serif"
              fontWeight="700"
              fontSize="12"
              letterSpacing="1"
            >
              cash
            </text>
          </svg>
        );
      case 'orange':
        return (
          <svg viewBox="0 0 180 48" className="h-full w-full max-w-[140px]" aria-hidden="true">
            <rect x="8" y="6" width="36" height="36" rx="4" fill="#111111" />
            <rect x="8" y="6" width="36" height="19" rx="4" fill="#ff6600" />
            <text
              x="26"
              y="36"
              textAnchor="middle"
              fill="#ff8533"
              fontFamily="Cairo, sans-serif"
              fontWeight="900"
              fontSize="11"
            >
              cash
            </text>
            <text
              x="54"
              y="26"
              fill="#ff6600"
              fontFamily="Cairo, sans-serif"
              fontWeight="900"
              fontSize="19"
            >
              Orange
            </text>
            <text
              x="54"
              y="40"
              fill="#111111"
              fontFamily="Cairo, sans-serif"
              fontWeight="700"
              fontSize="12"
            >
              Cash
            </text>
          </svg>
        );
      case 'wepay':
        return (
          <svg viewBox="0 0 180 48" className="h-full w-full max-w-[140px]" aria-hidden="true">
            <rect x="8" y="6" width="42" height="36" rx="10" fill="#5b1f8c" />
            <text
              x="29"
              y="32"
              textAnchor="middle"
              fill="#ffffff"
              fontFamily="Cairo, sans-serif"
              fontWeight="900"
              fontSize="22"
            >
              we
            </text>
            <text
              x="60"
              y="31"
              fill="#5b1f8c"
              fontFamily="Cairo, sans-serif"
              fontWeight="900"
              fontSize="22"
              letterSpacing="-0.5"
            >
              Pay
            </text>
          </svg>
        );
      case 'axis':
        return (
          <svg viewBox="0 0 180 48" className="h-full w-full max-w-[140px]" aria-hidden="true">
            <rect x="8" y="6" width="36" height="36" rx="8" fill="#0d4a8a" />
            <path d="M26 11l11 24h-5.5L26 23l-5.5 12H15l11-24z" fill="#ffffff" />
            <circle cx="26" cy="33" r="3" fill="#4cc9f0" />
            <text
              x="54"
              y="31"
              fill="#0d4a8a"
              fontFamily="Cairo, sans-serif"
              fontWeight="900"
              fontSize="22"
              letterSpacing="0.5"
            >
              AXIS
            </text>
          </svg>
        );
    }
  }

  const dims = size === 'sm' ? 'w-9 h-9 rounded-lg text-[10px]' : size === 'lg' ? 'w-14 h-14 rounded-2xl text-xs' : 'w-12 h-12 rounded-xl text-[11px]';

  switch (id) {
    case 'vodafone':
      return (
        <div className={`${dims} flex items-center justify-center bg-[#e60000] text-white shadow-sm shrink-0`}>
          <svg viewBox="0 0 36 36" className="w-3/4 h-3/4" aria-hidden="true">
            <circle cx="18" cy="18" r="14" fill="none" stroke="white" strokeWidth="2.5" opacity="0.28" />
            <path d="M21 8c-5.5 1-9.5 6-9.5 11.5 0 4.8 3.2 8 7.5 8s7.2-2.9 7.2-7.1c0-3.7-2.6-6.2-5.9-6.2-1.4 0-2.7.5-3.4 1.3.2-3 2-5.4 4.1-7.5z" fill="white" />
          </svg>
        </div>
      );
    case 'etisalat':
      return (
        <div className={`${dims} flex items-center justify-center bg-[#5fa318] text-white font-black shadow-sm shrink-0`}>
          <span className="tracking-tighter leading-none text-[1.15em]">e&amp;</span>
        </div>
      );
    case 'orange':
      return (
        <div className={`${dims} flex items-center justify-center bg-[#ff6600] text-white font-black shadow-sm shrink-0`}>
          <svg viewBox="0 0 36 36" className="w-3/4 h-3/4" aria-hidden="true">
            <rect x="4" y="6" width="28" height="24" rx="4" fill="#111" />
            <rect x="4" y="6" width="28" height="14" rx="4" fill="#ff6600" />
            <text x="18" y="25.5" textAnchor="middle" fill="#ff8533" fontSize="8" fontWeight="900" fontFamily="Cairo, sans-serif">
              cash
            </text>
          </svg>
        </div>
      );
    case 'wepay':
      return (
        <div className={`${dims} flex items-center justify-center bg-gradient-to-br from-[#6f2da8] to-[#3f1463] text-white font-black shadow-sm shrink-0`}>
          <span className="tracking-tight leading-none text-[1.1em]">we</span>
        </div>
      );
    case 'axis':
      return (
        <div className={`${dims} flex items-center justify-center bg-gradient-to-br from-[#1976d2] to-[#0b3f74] text-white shadow-sm shrink-0`}>
          <svg viewBox="0 0 36 36" className="w-3/4 h-3/4" aria-hidden="true">
            <path d="M18 6l10 22h-5l-5-11-5 11H8L18 6z" fill="white" />
            <circle cx="18" cy="25" r="3" fill="#4cc9f0" />
          </svg>
        </div>
      );
  }
};
