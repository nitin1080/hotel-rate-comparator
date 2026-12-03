import React, { useEffect, useRef, useState } from 'react';
import { CityOption, ScenarioMode, SearchHotelsResponse } from './types';

const SCENARIO_OPTIONS: Array<{ value: ScenarioMode; label: string }> = [
  { value: 'default', label: 'Live Dummy Data (Default)' },
  { value: 'supplierA_cheaper', label: 'Supplier A Cheaper' },
  { value: 'supplierB_cheaper', label: 'Supplier B Cheaper' },
  { value: 'same_rate', label: 'Same Rate (Deterministic Tie -> A)' },
  { value: 'supplierA_fails', label: 'Supplier A Fails, B Succeeds' },
  { value: 'both_fail', label: 'Both Suppliers Fail (Error)' },
  { value: 'supplierA_empty', label: 'Supplier A Empty, B Available' },
  { value: 'both_empty', label: 'Both Return Empty (No hotels found)' },
  { value: 'supplierA_slow', label: 'Supplier A >5s Timeout (Proceed with B)' },
  { value: 'supplierA_fails_twice', label: 'Supplier A Fails 2x Then Succeeds (Retry)' },
];

function formatDateInput(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().split('T')[0];
}

export function App() {
  const [city, setCity] = useState('New York');
  const [checkIn, setCheckIn] = useState(() => formatDateInput(1));
  const [checkOut, setCheckOut] = useState(() => formatDateInput(3));
  const [scenario, setScenario] = useState<ScenarioMode>('default');
  const [cities, setCities] = useState<CityOption[]>([
    { city: 'New York', country: 'USA' },
    { city: 'London', country: 'UK' },
    { city: 'Paris', country: 'France' },
    { city: 'Tokyo', country: 'Japan' },
    { city: 'Mumbai', country: 'India' },
    { city: 'San Francisco', country: 'USA' },
  ]);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SearchHotelsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch('/api/cities')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { cities?: CityOption[] } | null) => {
        if (data?.cities && data.cities.length > 0) {
          setCities(data.cities);
        }
      })
      .catch(() => {
        // Keep default city chips if backend isn't reachable yet
      });
  }, []);

  const handleCancelSearch = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!city.trim()) {
      setError('Please enter a city name.');
      return;
    }
    if (!checkIn || !checkOut) {
      setError('Please select both check-in and check-out dates.');
      return;
    }
    if (new Date(checkOut) <= new Date(checkIn)) {
      setError('Check-out date must be after check-in date.');
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setLoading(true);

    try {
      const response = await fetch('/api/search-hotels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          city: city.trim(),
          checkIn,
          checkOut,
          scenario,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `Request failed with status ${response.status}`);
      }

      setResult(data as SearchHotelsResponse);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Search was cancelled mid-way. Temporal workflow stopped gracefully.');
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('An unexpected error occurred while searching hotels.');
      }
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  };

  return (
    <div className="page">
      <div className="container">
        <header className="header">
          <span className="badge">Temporal Workflows + React</span>
          <h1>Hotel Rate Comparator</h1>
          <p className="subtitle">
            Compare live rates from Supplier A &amp; Supplier B in parallel with durable retries
            and 5s timeout protection.
          </p>
        </header>

        <form className="card form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="city">City</label>
            <input
              id="city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. New York, London, Paris..."
              list="dummy-cities"
              required
            />
            <datalist id="dummy-cities">
              {cities.map((c) => (
                <option key={c.city} value={c.city}>
                  {c.city}, {c.country}
                </option>
              ))}
            </datalist>
            <div className="city-chips">
              {cities.map((c) => (
                <button
                  key={c.city}
                  type="button"
                  className={`chip ${city.toLowerCase() === c.city.toLowerCase() ? 'active' : ''}`}
                  onClick={() => setCity(c.city)}
                >
                  {c.city}
                </button>
              ))}
            </div>
          </div>

          <div className="date-row">
            <div className="field">
              <label htmlFor="checkIn">Check-in Date</label>
              <input
                id="checkIn"
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="checkOut">Check-out Date</label>
              <input
                id="checkOut"
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="scenario">Test Scenario (Dummy Data Behavior)</label>
            <select
              id="scenario"
              value={scenario}
              onChange={(e) => setScenario(e.target.value as ScenarioMode)}
            >
              {SCENARIO_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="actions">
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Searching Hotels...' : 'Find Best Rate'}
            </button>
            {loading && (
              <button
                type="button"
                className="btn-secondary"
                onClick={handleCancelSearch}
              >
                Cancel Search
              </button>
            )}
          </div>
        </form>

        {loading && (
          <div className="card status-card loading" role="status" aria-live="polite">
            <div className="spinner" />
            <div>
              <strong>Querying Supplier A &amp; Supplier B in parallel...</strong>
              <p>Orchestrated by Temporal workflow (5s per-supplier timeout, up to 3 retries).</p>
            </div>
          </div>
        )}

        {error && (
          <div className="card status-card error" role="alert">
            <strong>Search Error</strong>
            <p>{error}</p>
          </div>
        )}

        {result && result.status === 'not_found' && (
          <div className="card status-card empty">
            <strong>{result.message}</strong>
            <p>
              Neither supplier returned available hotels for {result.city} ({result.checkIn} to{' '}
              {result.checkOut}).
            </p>
          </div>
        )}

        {result && result.status === 'found' && (
          <section className="card result-card" aria-label="Best Hotel Rate">
            <div className="result-header">
              <span className="winner-pill">Best Rate Found</span>
              {result.workflowId && (
                <span className="workflow-id">Workflow: {result.workflowId}</span>
              )}
            </div>

            <div className="result-main">
              <div>
                <div className="label">Hotel Name</div>
                <div className="hotel-name">{result.hotelName}</div>
              </div>
              <div className="price-box">
                <div className="label">Price</div>
                <div className="price">${result.price}</div>
              </div>
            </div>

            <div className="supplier-row">
              <span className="label">Winning Supplier:</span>{' '}
              <strong className="supplier-tag">{result.supplier}</strong>
            </div>

            <div className="breakdown">
              <div className="breakdown-item">
                <span className="breakdown-title">Supplier A</span>
                <span className={`pill pill-${result.supplierResults.supplierA.status}`}>
                  {result.supplierResults.supplierA.status}
                </span>
                <span className="breakdown-detail">
                  {result.supplierResults.supplierA.cheapestHotel
                    ? `${result.supplierResults.supplierA.cheapestHotel.name} — $${result.supplierResults.supplierA.cheapestHotel.price}`
                    : result.supplierResults.supplierA.error || 'No hotels'}
                </span>
              </div>

              <div className="breakdown-item">
                <span className="breakdown-title">Supplier B</span>
                <span className={`pill pill-${result.supplierResults.supplierB.status}`}>
                  {result.supplierResults.supplierB.status}
                </span>
                <span className="breakdown-detail">
                  {result.supplierResults.supplierB.cheapestHotel
                    ? `${result.supplierResults.supplierB.cheapestHotel.name} — $${result.supplierResults.supplierB.cheapestHotel.price}`
                    : result.supplierResults.supplierB.error || 'No hotels'}
                </span>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default App;
