import { lazy } from 'react';

const Chart = lazy(() => import('./chart'));

export function Page() {
  return <Chart />;
}
