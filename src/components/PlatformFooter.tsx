import React from 'react';

export const PlatformFooter: React.FC = () => {
  return (
    <footer className="mt-8 pb-36 md:pb-8">
      <div className="border-t border-border pt-4 text-center">
        <p className="text-[12px] font-bold text-foreground/80">
          © 2026 xBet — جميع الحقوق محفوظة لدى شركة xBet
        </p>
        <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
          التصميم والشعار والمحتوى والصور والأكواد ملكية خاصة ومحمية بحقوق الطبع والنشر. يُمنع نسخها أو تقليدها أو إعادة استخدامها كلياً أو جزئياً، بما في ذلك عبر أدوات الذكاء الاصطناعي، دون إذن كتابي من الشركة.
        </p>
      </div>
    </footer>
  );
};
