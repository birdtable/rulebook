import { useEffect, useState } from 'react';

export function Panel() {
  useEffect(() => {
    const id = setInterval(() => {}, 1000);
    return () => {
      clearInterval(id);
    };
  }, []);
  return <div />;
}
