import {
  ArrowLeft,
  CalendarPlus,
  Filter,
  SearchX,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CategoryCard, SpaceCard } from '@/components/common';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  SearchBar,
  StatusBadge,
} from '@/components/ui';
import {
  allStatusVariants,
  sampleCategories,
  sampleSpaces,
} from '@/data/mockSpaces';
import type { CampusSpace } from '@/types/space';

/**
 * Development-only showcase verifying Phase 02 design tokens and reusable components.
 */
export function ComponentsPreviewPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSpace, setSelectedSpace] = useState<CampusSpace | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const filteredSpaces = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return sampleSpaces.filter((space) => {
      const matchesCategory =
        !selectedCategory ||
        space.category === selectedCategory ||
        space.broadCategory === selectedCategory;
      const matchesQuery =
        !query ||
        space.name.toLowerCase().includes(query) ||
        space.code.toLowerCase().includes(query) ||
        space.building.toLowerCase().includes(query) ||
        space.category.toLowerCase().includes(query) ||
        space.facilities.some((item) => item.toLowerCase().includes(query));

      return matchesCategory && matchesQuery;
    });
  }, [searchQuery, selectedCategory]);

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory(null);
  };

  return (
    <div className="space-y-section">
      <PageHeader
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-blue-200 bg-blue-50 px-3 py-1 text-caption font-semibold text-primary">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Development Preview · Phase 02 Design System
          </span>
        }
        title="UI Components & Design System"
        description="Reusable interface primitives, status indicators, and campus space cards rendered with static mock data."
        actions={
          <>
            <Link to="/">
              <Button variant="outline" size="md" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Back to Home
              </Button>
            </Link>
            <Button
              variant="primary"
              size="md"
              leftIcon={<CalendarPlus className="h-4 w-4" />}
              onClick={resetFilters}
            >
              Reset Preview State
            </Button>
          </>
        }
      />

      {/* Buttons Showcase */}
      <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
        <div className="space-y-1">
          <h2 className="text-section-title font-semibold text-navy">Buttons</h2>
          <p className="text-body text-muted">
            Primary, secondary, outline, and danger variants across sizes and disabled/loading states.
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">Primary Action</Button>
            <Button variant="secondary">Secondary Action</Button>
            <Button variant="outline">Outline Action</Button>
            <Button variant="danger" leftIcon={<Trash2 className="h-4 w-4" />}>
              Danger Action
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <Button size="sm" variant="primary">
              Small
            </Button>
            <Button size="md" variant="primary">
              Medium
            </Button>
            <Button size="lg" variant="primary">
              Large
            </Button>
            <Button variant="primary" disabled>
              Disabled Primary
            </Button>
            <Button variant="outline" disabled>
              Disabled Outline
            </Button>
            <Button variant="secondary" isLoading>
              Submitting
            </Button>
          </div>
        </div>
      </section>

      {/* Status Badges Showcase */}
      <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
        <div className="space-y-1">
          <h2 className="text-section-title font-semibold text-navy">Status Badges</h2>
          <p className="text-body text-muted">
            All six space availability and reservation approval variants.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {allStatusVariants.map((status) => (
            <StatusBadge key={status} status={status} />
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          {allStatusVariants.map((status) => (
            <StatusBadge key={`${status}-sm`} status={status} size="sm" />
          ))}
        </div>
      </section>

      {/* Category Cards Showcase */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-section-title font-semibold text-navy">Category Cards</h2>
            <p className="text-body text-muted">
              Click any category card to filter the sample space cards below.
            </p>
          </div>
          {selectedCategory && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Filter className="h-3.5 w-3.5" />}
              onClick={() => setSelectedCategory(null)}
            >
              Clear Category: {selectedCategory}
            </Button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sampleCategories.map((category) => (
            <CategoryCard
              key={category.id}
              icon={category.icon}
              name={category.name}
              description={category.description}
              itemCount={category.itemCount}
              onSelect={() =>
                setSelectedCategory((prev) =>
                  prev === category.name ? null : category.name,
                )
              }
              className={
                selectedCategory === category.name
                  ? 'border-primary ring-2 ring-primary/20'
                  : ''
              }
            />
          ))}
        </div>
      </section>

      {/* SearchBar & SpaceCards Showcase */}
      <section className="space-y-5">
        <div className="space-y-1">
          <h2 className="text-section-title font-semibold text-navy">
            SearchBar &amp; Space Cards
          </h2>
          <p className="text-body text-muted">
            Interactive client-side filter over static sample spaces (no backend connected).
          </p>
        </div>

        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Try searching 'Auditorium', 'Lab', 'Projector', or 'Library'..."
          ariaLabel="Filter sample campus spaces"
        />

        {selectedSpace && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-blue-200 bg-blue-50 px-4 py-3 text-body text-navy">
            <span>
              Selected preview space: <strong>{selectedSpace.name}</strong> ({selectedSpace.code})
              — {selectedSpace.building}, {selectedSpace.floor}.
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedSpace(null)}
            >
              Dismiss
            </Button>
          </div>
        )}

        {filteredSpaces.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredSpaces.map((space) => (
              <SpaceCard
                key={space.id}
                space={space}
                onViewDetails={setSelectedSpace}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={SearchX}
            heading="No matching campus spaces"
            description="No sample spaces match your current search query or selected category."
            action={
              <Button variant="primary" size="sm" onClick={resetFilters}>
                Reset Filters
              </Button>
            }
          />
        )}
      </section>

      {/* EmptyState & LoadingState Showcase */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-section-title font-semibold text-navy">Empty State</h2>
          <EmptyState
            icon={SearchX}
            heading="No bookings found"
            description="You have not submitted any room reservation requests for this semester yet."
            action={
              <Button variant="primary" size="sm">
                Explore Campus Spaces
              </Button>
            }
          />
        </div>

        <div className="space-y-3">
          <h2 className="text-section-title font-semibold text-navy">Loading States</h2>
          <div className="space-y-4">
            <LoadingState size="sm" message="Checking slot availability..." />
            <LoadingState size="md" message="Loading campus space directory..." />
          </div>
        </div>
      </section>
    </div>
  );
}
