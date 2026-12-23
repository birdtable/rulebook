import { useEffect, useState } from 'react';

export function Panel() {
  useEffect(() => {
    const observer = new IntersectionObserver(() => {});
    observer.observe(document.body);
  }, []);
  return <div />;
}
