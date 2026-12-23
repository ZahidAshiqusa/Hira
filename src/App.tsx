import { useCallback, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { PublicStorefront } from './components/PublicStorefront';
import { AdminDashboard } from './components/AdminDashboard';
import { ToastStack, type ToastNotice } from './components/Toast';

export default function App() {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');

  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const nextIdRef = useRef(1);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((message: string, kind: 'success' | 'error' = 'success') => {
    const id = nextIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      {isAdminRoute ? (
        <AdminDashboard onToast={pushToast} />
      ) : (
        <PublicStorefront onToast={pushToast} />
      )}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </MotionConfig>
  );
}
