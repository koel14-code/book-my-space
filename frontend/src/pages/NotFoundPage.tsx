import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

/**
 * Fallback route view for unmatched paths.
 */
export function NotFoundPage() {
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 text-center shadow-sm sm:p-8">
      <p className="text-sm font-semibold text-[#3B82F6]">404</p>
      <h1 className="mt-1 text-2xl font-bold text-[#172554]">Page not found</h1>
      <p className="mt-2 text-sm text-slate-600">
        The requested route does not exist in BOOK MY SPACE.
      </p>
      <Link
        to="/"
        className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-600"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Discover
      </Link>
    </section>
  );
}
