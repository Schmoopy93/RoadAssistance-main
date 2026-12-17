export const LIST_PAGE_SIZE = 8;

export function paginateItems<T>(items: T[], page: number, pageSize = LIST_PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: safePage,
    totalPages,
    total: items.length,
  };
}

export function ListPager({
  page,
  totalPages,
  total,
  onChange,
  label,
}: {
  page: number;
  totalPages: number;
  total: number;
  onChange: (next: number) => void;
  label?: string;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav className="list-pager" aria-label={label ?? "Stranice"}>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Prethodna
      </button>
      <span className="list-pager__meta">
        Strana {page} / {totalPages}
        <small>{total} stavki</small>
      </span>
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        Sledeća
      </button>
    </nav>
  );
}

export function ListFilterBar<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={className ? `list-filters ${className}` : "list-filters"}
      role="tablist"
      aria-label={label ?? "Filteri"}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          className={value === option.value ? "list-filter list-filter--active" : "list-filter"}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
