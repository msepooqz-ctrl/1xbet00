import React from 'react';
import { PaymentMethodId } from '../types';

interface PaymentBadgeProps {
  id: PaymentMethodId;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'badge' | 'wide';
}

const LOGOS: Record<
  PaymentMethodId,
  {
    alt: string;
    wideSrc: string;
    badgeSrc: string;
  }
> = {
  vodafone: {
    alt: 'فودافون كاش',
    wideSrc: '/assets/payments/vodafone.svg',
    badgeSrc: '/assets/payments/vodafone-icon.jpg'
  },
  etisalat: {
    alt: 'اتصالات كاش',
    wideSrc: '/assets/payments/etisalat-icon.jpg',
    badgeSrc: '/assets/payments/etisalat-icon.jpg'
  },
  orange: {
    alt: 'أورنج كاش',
    wideSrc: '/assets/payments/orange.svg',
    badgeSrc: '/assets/payments/orange.svg'
  },
  wepay: {
    alt: 'وي باي',
    wideSrc: '/assets/payments/wepay-icon.jpg',
    badgeSrc: '/assets/payments/we.svg'
  },
  axis: {
    alt: 'اكسس',
    wideSrc: '/assets/payments/axis-icon.jpg',
    badgeSrc: '/assets/payments/axis-icon.jpg'
  }
};

export const PaymentBadge: React.FC<PaymentBadgeProps> = ({ id, size = 'md', variant = 'badge' }) => {
  const logo = LOGOS[id];

  if (variant === 'wide') {
    if (id === 'orange') {
      return (
        <div className="flex h-full w-full items-center justify-center gap-2.5" dir="ltr">
          <img
            src={logo.wideSrc}
            alt={logo.alt}
            referrerPolicy="no-referrer"
            draggable={false}
            className="h-11 w-11 shrink-0 rounded-md object-contain"
          />
          <div className="flex flex-col items-start leading-none">
            <span className="text-[19px] font-black tracking-tight text-[#ff7900]">Orange</span>
            <span className="mt-0.5 text-[11px] font-extrabold text-[#111827]">Cash</span>
          </div>
        </div>
      );
    }

    if (id === 'axis') {
      return (
        <div className="flex h-full w-full items-center justify-center gap-2.5" dir="ltr">
          <img
            src={logo.wideSrc}
            alt={logo.alt}
            referrerPolicy="no-referrer"
            draggable={false}
            className="h-11 w-11 shrink-0 rounded-xl object-cover"
          />
          <div className="flex flex-col items-start leading-none">
            <span className="text-[20px] font-black tracking-tight text-[#0f172a]">Axis</span>
            <span className="mt-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#00c896]">
              Wallet
            </span>
          </div>
        </div>
      );
    }

    if (id === 'vodafone') {
      return (
        <img
          src={logo.wideSrc}
          alt={logo.alt}
          referrerPolicy="no-referrer"
          draggable={false}
          className="h-full max-h-[42px] w-full max-w-[156px] object-contain"
        />
      );
    }

    if (id === 'etisalat') {
      return (
        <img
          src={logo.wideSrc}
          alt={logo.alt}
          referrerPolicy="no-referrer"
          draggable={false}
          className="h-full max-h-[58px] w-full max-w-[140px] object-contain"
        />
      );
    }

    return (
      <img
        src={logo.wideSrc}
        alt={logo.alt}
        referrerPolicy="no-referrer"
        draggable={false}
        className="h-full max-h-[56px] w-full max-w-[140px] object-contain"
      />
    );
  }

  const dims =
    size === 'sm'
      ? 'w-9 h-9 rounded-lg'
      : size === 'lg'
        ? 'w-14 h-14 rounded-2xl'
        : 'w-12 h-12 rounded-xl';

  const bgClass =
    id === 'vodafone'
      ? 'bg-[#e60000]'
      : id === 'orange'
        ? 'bg-[#ff7900]'
        : id === 'wepay'
          ? 'bg-[#5b2c91]'
          : id === 'axis'
            ? 'bg-[#00d19e]'
            : 'bg-white border border-slate-200';

  return (
    <div className={`${dims} ${bgClass} flex shrink-0 items-center justify-center overflow-hidden shadow-sm`}>
      <img
        src={logo.badgeSrc}
        alt={logo.alt}
        referrerPolicy="no-referrer"
        draggable={false}
        className={id === 'etisalat' ? 'h-full w-full object-contain p-0.5' : 'h-full w-full object-cover'}
      />
    </div>
  );
};
