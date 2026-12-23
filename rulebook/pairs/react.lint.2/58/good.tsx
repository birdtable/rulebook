import { useEffect, useState } from 'react';

export function Panel() {
  useEffect(() => {
    const id = setTimeout(() => {}, 1000);
    return () => {
      clearTimeout(id);
    };
  }, []);
  return <div />;
}
