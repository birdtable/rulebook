import { lazy } from 'react';

export function Page() {
  const Chart = lazy(() => import('./chart'));
  return <Chart />;
}
