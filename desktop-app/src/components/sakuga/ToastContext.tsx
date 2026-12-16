import React, { createContext, useCallback, useContext, useRef } from 'react';
import { SakugaToast, SakugaToastHandle } from './SakugaComponents';

interface ToastContextValue {
  showToast: (message: string) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  hideToast: () => {},
});

export const ToastProvider: React.FC<{
  enabled: boolean;
  children: React.ReactNode;
}> = ({ enabled, children }) => {
  const toastRef = useRef<SakugaToastHandle>(null);

  const showToast = useCallback(
    (message: string) => {
      if (!enabled) return;
      toastRef.current?.show(message);
    },
    [enabled]
  );

  const hideToast = useCallback(() => {
    toastRef.current?.hide();
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, hideToast }}>
      {children}
      <SakugaToast
        ref={toastRef}
        duration={2.6}
        style={{
          position: 'fixed',
          right: '24px',
          bottom: '24px',
          zIndex: 60,
          pointerEvents: 'auto',
        }}
      />
    </ToastContext.Provider>
  );
};

export function useSakugaToast(): ToastContextValue {
  return useContext(ToastContext);
}
