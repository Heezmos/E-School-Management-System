export default function Loading() {
  return (
    <main className="route-loading" role="status" aria-live="polite">
      <div className="route-loading__mark" aria-hidden="true">E</div>
      <div className="route-loading__label">Opening your E-School workspace</div>
      <div className="route-loading__track" aria-hidden="true" />
    </main>
  );
}
