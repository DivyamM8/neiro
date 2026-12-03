export function Placeholder({ title, phase }: { title: string; phase?: string }) {
  return (
    <div className="px-4 pt-6 md:px-8 md:pt-10">
      <h1 className="text-2xl font-bold md:text-3xl">{title}</h1>
      {phase && <p className="mt-2 text-sm text-muted">Coming in {phase}.</p>}
    </div>
  );
}
