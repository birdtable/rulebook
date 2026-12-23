import { useEffect, useState } from 'react';

export function Panel() {
  useEffect(() => {
    fetch('/items');
  }, []);
  return <div />;
}
