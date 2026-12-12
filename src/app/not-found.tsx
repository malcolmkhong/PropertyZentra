import Link from "next/link";
import { Search } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <p className="font-serif text-6xl font-semibold text-bronze">404</p>
        <h1 className="mt-3 font-serif text-xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you are looking for may have been moved, sold, or never existed. Try searching our listings or explore areas instead.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/properties" className="inline-flex items-center gap-2 rounded-md bg-charcoal px-4 py-2 text-sm font-medium text-white hover:bg-charcoal-light">
            <Search className="h-4 w-4" /> Browse properties
          </Link>
          <Link href="/" className="inline-flex items-center rounded-md border bg-card px-4 py-2 text-sm font-medium hover:bg-muted">
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
