import { lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';

const Encyclopedia = lazy(() => import('../components/Encyclopedia'));

// /guide — the guide's own, linkable address. Open to everyone (owner, 2026-12-24).
export default function GuidePage() {
  const navigate = useNavigate();
  return (
    <Suspense fallback={<div className="fixed inset-0 z-[100] bg-[#0d0f12]" />}>
      <Encyclopedia onClose={() => navigate('/')} />
    </Suspense>
  );
}
