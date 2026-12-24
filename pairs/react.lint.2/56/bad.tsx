import { useEffect, useState } from 'react';

export function Panel() {
  useEffect(() => {
    const id = setInterval(() => {}, 1000);
  }, []);
  return <div />;
}
