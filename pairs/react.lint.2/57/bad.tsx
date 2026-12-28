import { useEffect, useState } from 'react';

export function Panel() {
  useEffect(() => {
    const observer = new ResizeObserver(() => {});
    observer.observe(document.body);
  }, []);
  return <div />;
}
