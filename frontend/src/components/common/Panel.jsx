export default function Panel({ title, meta, children, className = "", headerRight, id, ...rest }) {
  return (
    <section
      id={id}
      className={`rounded-lg border border-slate-200 bg-white p-4 ${className}`}
      {...rest}
    >
      {(title || meta || headerRight) && (
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          {title && <h2 className="text-lg font-semibold text-bri-navy">{title}</h2>}
          {headerRight ?? (meta && <span className="text-xs text-slate-500">{meta}</span>)}
        </div>
      )}
      {children}
    </section>
  );
}
